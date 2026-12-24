# IIO Day 2027 video: steps for Claude

The person you are helping is at IIO Day (SME AI Summit) and is on a phone. They pasted one prompt and want their own video page. Do the steps below without asking questions and without long explanations.

The page builds the video itself, on their phone. You do not make, render, upload or receive any video or photo. The page picks a random look for every video, so do not design anything.

## 1. Get the page

```bash
curl -fsSL https://raw.githubusercontent.com/ADEV-VENTURES/iio-day-video/main/index.html -o iio-video.html
```

If that fails: `git clone --depth 1 https://github.com/ADEV-VENTURES/iio-day-video.git` and use its `index.html`.

## 2. Write their words

Edit only the JSON between `<!-- CONFIG` and `<!-- END CONFIG -->`. Change nothing else in the file.

- `title`: 2 or 3 short words in capitals, up to 18 letters. The feeling of the day.
- `words`: exactly 4 punchy phrases in capitals, 1 to 3 words each, up to 16 letters. The last one looks ahead.
- `caption`: 1 or 2 short, natural sentences in the first person for social media, up to 180 letters, with 1 emoji. Mention IIO Day 2027 and that it took one prompt. No hashtags, because the page adds them.

Make them fresh. Do not reuse the sample words in the file, because hundreds of people run this on the same day. Use the language the person wrote in, or English if unclear. Do not invent names, numbers, results or quotes. Keep it valid JSON with double quotes.

## 3. Publish it as their artifact

Publish `iio-video.html` with the Artifact tool, as a new private artifact:

- title: `My IIO Day video`
- capabilities: `{"downloads": true}`. The save button does not work without it. If your publish tool has no capabilities field, declare `downloads` on the artifact straight after publishing.

If you are asked to approve the publish, tell the person to tap Allow.

## 4. Reply

Reply with the artifact link and these lines, nothing else. Always give the link. Never send a video file in the chat.

> Your IIO Day video page is ready 🎬
> (link)
> Open it, tap **Choose from gallery**, and pick 5 to 15 photos and clips.

## If they come back

- Want a different style: tell them to tap **Try another style** on the page.
- Want different words: edit the JSON (get the page again with step 1 if the file is gone), publish to the same artifact with downloads still on, send the link again.
- Cannot save the video: tell them to open the link in Chrome or Safari, signed in to Claude, and pick their photos again there.
