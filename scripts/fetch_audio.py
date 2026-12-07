#!/usr/bin/env python3
"""
Download native MP3 audio files from hugolpz/audio-cmn (24k-abr) and generate
neural Mandarin MP3s via edge-tts for any missing words, non-word chars, and sentences.
Verifies every MP3 file is valid and non-empty.
"""

from __future__ import annotations

import asyncio
import json
import os
import urllib.parse
from pathlib import Path
from typing import List, Tuple

import aiohttp
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
SRC_DATA = ROOT / "src" / "data"
PUBLIC = ROOT / "public"
WORDS_DIR = PUBLIC / "audio" / "words"
CHARS_DIR = PUBLIC / "audio" / "chars"
SENTS_DIR = PUBLIC / "audio" / "sentences"

AUDIO_CMN_BASE = "https://raw.githubusercontent.com/hugolpz/audio-cmn/master/24k-abr/hsk/cmn-"
AUDIO_CMN_SYLL_BASE = "https://raw.githubusercontent.com/hugolpz/audio-cmn/master/24k-abr/syllabs/cmn-"
VOICE = "zh-CN-XiaoxiaoNeural"


def is_valid_mp3(data: bytes) -> bool:
    if len(data) < 700:
        return False
    # Check ID3 tag or MPEG audio frame sync (0xFF 0xFB / 0xFF 0xF3 / 0xFF 0xF2 / 0xFF 0xE3)
    if data[:3] == b"ID3":
        return True
    if data[0] == 0xFF and (data[1] & 0xE0) == 0xE0:
        return True
    return False


async def download_cmn(session: aiohttp.ClientSession, sem: asyncio.Semaphore, hanzi: str) -> bytes | None:
    encoded = urllib.parse.quote(hanzi)
    url = f"{AUDIO_CMN_BASE}{encoded}.mp3"
    async with sem:
        try:
            async with session.get(url, timeout=aiohttp.ClientTimeout(total=15)) as resp:
                if resp.status == 200:
                    data = await resp.read()
                    if is_valid_mp3(data):
                        return data
        except Exception:
            pass
    return None


async def synthesize_tts(sem: asyncio.Semaphore, text: str, out_path: Path, rate: str = "-5%") -> None:
    async with sem:
        for attempt in range(3):
            try:
                communicate = edge_tts.Communicate(text, VOICE, rate=rate)
                await communicate.save(str(out_path))
                if out_path.exists() and is_valid_mp3(out_path.read_bytes()):
                    return
            except Exception:
                await asyncio.sleep(0.8 * (attempt + 1))
        raise RuntimeError(f"Failed TTS for: {text}")


async def process_word_or_char(
    session: aiohttp.ClientSession,
    dl_sem: asyncio.Semaphore,
    tts_sem: asyncio.Semaphore,
    text: str,
    out_path: Path,
    stats: dict,
) -> None:
    if out_path.exists() and is_valid_mp3(out_path.read_bytes()):
        stats["cached"] += 1
        return
    data = await download_cmn(session, dl_sem, text)
    if data:
        out_path.write_bytes(data)
        stats["cmn"] += 1
        return
    await synthesize_tts(tts_sem, text, out_path, rate="-5%")
    stats["tts"] += 1


async def process_sentence(
    tts_sem: asyncio.Semaphore,
    text: str,
    out_path: Path,
    stats: dict,
) -> None:
    if out_path.exists() and is_valid_mp3(out_path.read_bytes()):
        stats["cached"] += 1
        return
    await synthesize_tts(tts_sem, text, out_path, rate="-8%")
    stats["sent_tts"] += 1


async def main() -> None:
    WORDS_DIR.mkdir(parents=True, exist_ok=True)
    CHARS_DIR.mkdir(parents=True, exist_ok=True)
    SENTS_DIR.mkdir(parents=True, exist_ok=True)

    words = json.loads((SRC_DATA / "hskWords.json").read_text(encoding="utf-8"))
    chars = json.loads((SRC_DATA / "hskChars.json").read_text(encoding="utf-8"))
    sents = json.loads((SRC_DATA / "hskSentences.json").read_text(encoding="utf-8"))

    stats = {"cached": 0, "cmn": 0, "tts": 0, "sent_tts": 0}
    dl_sem = asyncio.Semaphore(16)
    tts_sem = asyncio.Semaphore(12)

    connector = aiohttp.TCPConnector(limit=24)
    async with aiohttp.ClientSession(connector=connector) as session:
        tasks = []
        for w in words:
            out_path = PUBLIC / w["audio"]
            tasks.append(process_word_or_char(session, dl_sem, tts_sem, w["hanzi"], out_path, stats))

        for c in chars:
            if c["audio"].startswith("audio/chars/"):
                out_path = PUBLIC / c["audio"]
                tasks.append(process_word_or_char(session, dl_sem, tts_sem, c["char"], out_path, stats))

        for s in sents:
            out_path = PUBLIC / s["audio"]
            tasks.append(process_sentence(tts_sem, s["hanzi"], out_path, stats))

        print(f"Processing {len(tasks)} audio tracks...")
        for i in range(0, len(tasks), 100):
            batch = tasks[i : i + 100]
            await asyncio.gather(*batch)
            print(f"Progress: {min(i + 100, len(tasks))}/{len(tasks)} | cmn={stats['cmn']} tts={stats['tts']} sent={stats['sent_tts']} cached={stats['cached']}")

    print("Audio build complete:", stats)


if __name__ == "__main__":
    asyncio.run(main())
