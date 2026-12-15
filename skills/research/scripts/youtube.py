#!/usr/bin/env python3
"""Search YouTube and read video transcripts through yt-dlp. No API key.

Google's captions.download only works on videos you can edit, so the official
API cannot read other people's transcripts. yt-dlp reads the public caption
tracks instead.
"""

import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

YTDLP = os.environ.get("YTDLP_BIN") or shutil.which("yt-dlp")
# YouTube's own upload-date filters. Its sort-by-date parameter no longer works.
SINCE = {"week": "EgIIAw==", "month": "EgIIBA==", "year": "EgIIBQ=="}
VIDEO_ID = r"[A-Za-z0-9_-]{11}"
BLOCK_SECONDS = 30


class Failure(Exception):
    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


def run(args):
    if not YTDLP:
        raise Failure("yt-dlp not found. Install it, for example: brew install yt-dlp", 2)
    cmd = [YTDLP, "--ignore-config", "--no-warnings", *args]
    try:
        proc = subprocess.run(
            cmd, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120
        )
    except subprocess.TimeoutExpired:
        raise Failure("yt-dlp did not finish in 120 seconds")
    except OSError as error:
        raise Failure(f"cannot run yt-dlp: {error}", 2)
    if proc.returncode != 0:
        raise Failure((proc.stderr or "yt-dlp failed").strip()[-1500:])
    return proc.stdout


def clock(seconds):
    minutes, secs = divmod(int(seconds or 0), 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours}:{minutes:02}:{secs:02}" if hours else f"{minutes}:{secs:02}"


def video_id(value):
    if re.fullmatch(VIDEO_ID, value):
        return value
    parsed = urllib.parse.urlparse(value if "://" in value else f"https://{value}")
    host = (parsed.hostname or "").lower()
    found = None
    if host == "youtu.be":
        found = parsed.path.strip("/").split("/")[0]
    elif host == "youtube.com" or host.endswith(".youtube.com"):
        parts = parsed.path.strip("/").split("/")
        if parts[0] in ("shorts", "live", "embed") and len(parts) > 1:
            found = parts[1]
        else:
            found = urllib.parse.parse_qs(parsed.query).get("v", [""])[0]
    if not found or not re.fullmatch(VIDEO_ID, found):
        raise Failure(f"not a YouTube video URL or ID: {value}", 2)
    return found


def search(args):
    if not args.query.strip():
        raise Failure("the query is empty", 2)
    params = {"search_query": args.query}
    if args.since:
        params["sp"] = SINCE[args.since]
        target = "https://www.youtube.com/results?" + urllib.parse.urlencode(params)
    else:
        target = f"ytsearch{args.limit}:{args.query}"
    out = run([
        "--flat-playlist", "--dump-json", "--playlist-end", str(args.limit),
        "--extractor-args", "youtubetab:approximate_date", "--", target,
    ])
    # A results page can also list channels and playlists. Keep videos only.
    rows = [json.loads(line) for line in out.splitlines() if line.strip()]
    rows = [row for row in rows if re.fullmatch(VIDEO_ID, row.get("id") or "")]
    if not rows:
        print("No videos found.")
    for row in rows:
        facts = [row.get("channel") or "unknown channel"]
        if row.get("timestamp"):
            day = datetime.datetime.fromtimestamp(row["timestamp"], datetime.timezone.utc)
            facts.append(f"~{day:%Y-%m-%d}")
        if row.get("duration"):
            facts.append(clock(row["duration"]))
        if row.get("view_count") is not None:
            facts.append(f"{row['view_count']:,} views")
        print(f"{row.get('title')}\n  https://www.youtube.com/watch?v={row['id']}\n  {' | '.join(facts)}")


def base(code):
    return (code or "").split("-")[0].lower()


def pick_track(info, lang=None):
    """Return (kind, caption key), or None when nothing usable exists.

    Dubbed videos list an "-orig" track per dub, so the video's own language
    decides which one is the original.
    """
    manual = [key for key in info.get("subtitles") or {} if key != "live_chat"]
    auto = list(info.get("automatic_captions") or {})
    originals = [key for key in auto if key.endswith("-orig")]
    spoken = info.get("language") or (originals[0] if len(originals) == 1 else None)
    want = lang or spoken or "en"

    def match(keys):
        if want in keys:
            return want
        return next((key for key in keys if base(key) == base(want)), None)

    if match(manual):
        return "human", match(manual)
    # Captions in any other language come from a dub or a machine translation.
    kind = "auto" if not spoken or base(want) == base(spoken) else "auto-translated"
    if match(originals) or match(auto):
        return kind, match(originals) or match(auto)
    if not lang and manual:
        return "human", manual[0]
    return None


def blocks(events):
    """Merge caption fragments into timestamped blocks of about 30 seconds."""
    start, parts = None, []
    for event in events:
        text = "".join(seg.get("utf8", "") for seg in event.get("segs") or [])
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            continue
        at = event.get("tStartMs", 0) / 1000
        if start is not None and at - start >= BLOCK_SECONDS:
            yield start, " ".join(parts)
            start, parts = None, []
        if start is None:
            start = at
        parts.append(text)
    if parts:
        yield start, " ".join(parts)


def transcript(args):
    vid = video_id(args.video)
    url = f"https://www.youtube.com/watch?v={vid}"
    with tempfile.TemporaryDirectory(prefix="yt-") as work:
        raw = run(["--dump-single-json", "--skip-download", "--no-playlist", "--", url])
        info = json.loads(raw)
        track = pick_track(info, args.lang)
        if not track:
            wanted = f" in {args.lang}" if args.lang else ""
            raise Failure(f"No captions{wanted} for {url} ({info.get('title')}).", 3)
        kind, key = track
        info_path = os.path.join(work, "info.json")
        with open(info_path, "w", encoding="utf-8") as fh:
            fh.write(raw)
        run([
            "--load-info-json", info_path, "--skip-download",
            "--write-subs" if kind == "human" else "--write-auto-subs",
            "--sub-langs", re.escape(key), "--sub-format", "json3",
            "--output", os.path.join(work, "captions.%(ext)s"),
        ])
        files = [name for name in os.listdir(work) if name.endswith(".json3")]
        if not files:
            raise Failure(f"YouTube listed captions for {url} but returned none. Retry later.")
        with open(os.path.join(work, files[0]), encoding="utf-8") as fh:
            events = json.load(fh).get("events") or []

    day = info.get("upload_date") or ""
    day = f"{day[:4]}-{day[4:6]}-{day[6:]}" if len(day) == 8 else "unknown date"
    print(f"# {info.get('title')}\n{url}")
    print(f"{info.get('channel')} | {day} | {clock(info.get('duration'))} | captions: {kind} ({key})")
    if info.get("chapters"):
        print("\n## Chapters")
        for chapter in info["chapters"]:
            print(f"[{clock(chapter.get('start_time'))}] {chapter.get('title')}")
    print("\n## Transcript")
    for start, text in blocks(events):
        print(f"[{clock(start)}] {text}")


def limit(value):
    number = int(value)
    if not 1 <= number <= 50:
        raise argparse.ArgumentTypeError("must be between 1 and 50")
    return number


def main():
    parser = argparse.ArgumentParser(description="Search YouTube and read transcripts.")
    commands = parser.add_subparsers(dest="command", required=True)
    find = commands.add_parser("search", help="list matching videos")
    find.add_argument("query")
    find.add_argument("--limit", type=limit, default=10)
    find.add_argument("--since", choices=SINCE, help="uploaded within the last week, month, or year")
    find.set_defaults(handler=search)
    read = commands.add_parser("transcript", help="print a timestamped transcript")
    read.add_argument("video", help="video URL or ID")
    read.add_argument("--lang", help="caption language, default is the spoken language")
    read.set_defaults(handler=transcript)
    args = parser.parse_args()
    try:
        args.handler(args)
    except Failure as error:
        print(error, file=sys.stderr)
        return error.code
    return 0


if __name__ == "__main__":
    sys.exit(main())
