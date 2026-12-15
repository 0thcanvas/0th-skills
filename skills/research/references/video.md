# YouTube and other video

Videos are good for real workflows, tool names, and problems people hit. They are weak evidence for
API behavior, pricing, legal rules, or market size.

## Choose

Search by task and by tool: `<tool> workflow demo`, `<audience> <problem>`. Prefer videos that show
the work, name their tools, and give specific numbers. View count is a weak signal. Skip videos that
only repeat a launch announcement.

## Read

Keep only claims that could change a decision. For each one, note the video, the timestamp, and
whether the speaker showed it or only said it. A transcript cannot tell you what was on screen, so
say "said" unless you saw it. Link to the moment with `&t=SECONDS`. Skip sponsor copy.

The header names the caption type:

- `human`: uploaded by the channel.
- `auto`: speech recognition. Names, commands, and numbers are often wrong. Check them.
- `auto-translated`: a machine translation or an AI dub. Do not quote it.

## When a run fails

- Exit 2: yt-dlp is not installed, or the input is not a YouTube video.
- Exit 3: the video has no captions. Say so, and describe only its title, description, and chapters.
- Any other error: YouTube changes often and old yt-dlp versions break. Ask the user to update it
  (`brew upgrade yt-dlp`), then retry once. Do not pass it browser cookies to get past a block.

If a video has no captions, or the answer is on screen, the Gemini API accepts public YouTube URLs.
That needs the user's own API key, and the result is a model's reading of the video, not a
transcript. Offer it. Do not set it up unasked.

Do not use the official YouTube Data API for transcripts. Its `captions.download` method only works
on videos the user can edit.

## Check

Confirm important claims at the source: docs for product behavior, the repo for tools, the paper for
algorithms. Keep disagreements visible.
