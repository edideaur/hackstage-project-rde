"""Fingerprint one short BBC Radio 2 sample and return only track metadata."""

import asyncio
import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from aiohttp_retry import ExponentialRetry
from shazamio import Shazam
from shazamio.client import HTTPClient
from shazamio.exceptions import RateLimited


STREAM = (
    "https://as-hls-ww-live.akamaized.net/pool_74208725/live/ww/bbc_radio_two/"
    "bbc_radio_two.isml/bbc_radio_two-audio%3d96000.norewind.m3u8"
)


async def identify():
    with TemporaryDirectory() as directory:
        sample = Path(directory) / "sample.wav"
        subprocess.run(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
                "-live_start_index", "-2", "-i", STREAM, "-t", "12", "-vn",
                "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(sample),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=18,
            check=True,
        )
        audio = sample.read_bytes()
    async with (
        HTTPClient(retry_options=ExponentialRetry(attempts=1)) as http,
        Shazam(http_client=http) as shazam,
    ):
        proxy = os.environ.get("RADIO_PROXY")
        result = await asyncio.wait_for(shazam.recognize(audio, proxy=proxy), timeout=8)
    track = result.get("track") or {}
    title = track.get("title")
    if not title:
        return {"status": "no_match", "track": None}
    return {"status": "matched", "track": {"title": title, "artist": track.get("subtitle")}}


if __name__ == "__main__":
    try:
        recognition = asyncio.run(identify())
    except RateLimited:
        recognition = {"status": "rate_limited", "track": None}
    except Exception:
        # Upstream errors can include URLs or payloads; keep them off stdout.
        recognition = {"status": "unavailable", "track": None}
    print(json.dumps(recognition))
