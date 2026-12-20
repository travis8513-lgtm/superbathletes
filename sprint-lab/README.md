# Superb Athletes • Sprint Lab

Open **dist/index.html** in a recent desktop Chrome or Edge browser. No build, login, or analyzer subscription is needed. The single HTML file includes the practice movie, fonts, example data and illustrations. The private hosted preview and downloaded file have separate browser storage. If file storage is unavailable, use the private preview. Developers can also serve the folder over loopback with `python -m http.server 8000 --bind 127.0.0.1 --directory dist`.

## Try it in two minutes

1. Start with the example athlete. Select a graph point or step bar, then **Replay step**. Review the contact and flight readings. The opening illustration and animated example are simulations.
2. Open the progress and coaching views. Compare the same athlete at the same distance. Review the suggested focus, choose a target and write feedback. The example history is fictional.
3. Choose **New sprint → Try the 120 FPS practice clip** for an actual video file with numbered synthetic frames. This exercises the same player and marking controls used for phone video. Use **Go to frame**, then mark each event in order.

| Frame | Mark |
| --- | --- |
| 0 | Start |
| 42 | Left contact (L) |
| 65 | Toe-off (T) |
| 78 | Right contact (R) |
| 98 | Toe-off (T) |
| 208 | 10 yd |

Choose **Finish review**. Expect 1.733 seconds, 179 ms average contact, and 108 ms of flight between the contacts. The stopwatch example is 1.740 seconds. The last flight remains unknown until another touchdown. These deliberately sparse marks exercise the arithmetic and do not describe an entire athlete's sprint. A browser may require first clicking in the player or outside a text input to enable keyboard shortcuts.

## Test a phone clip

- Start with a consenting adult on a private device. Read [the one-page filming guide](docs/Filming-Guide.pdf). Keep the original clip and record capture FPS, direction, test distance, date and stopwatch time. A 10 yd clip with large, clear feet is a good first test.
- Add the athlete and record permission already obtained. Choose **New sprint**, an MP4 or MOV the browser can decode, and the actual capture rate. Confirm the export preserved one image per captured frame. See [video notes](docs/VIDEO.md).
- Use the arrow keys for individual frames. Mark the same start criterion each time. Mark each torso crossing and every visible touchdown and first airborne frame. Leave unclear events unmarked. A missing toe-off is different from zero ground time.
- For changes within a split, choose **Set lines** and calibrate the course. Edit each step and use the position picker at contact. Track the same landmark throughout. A hip position estimates forward motion. Shoe locations describe successive foot placements. Avoid mixing the two. Speed between positions is an interval average. With only crossing times, use the 10 yd averages.
- On unmarked turf, measure a straight course and place tape whenever possible. Otherwise select the estimated course, specify the assumed length and mark the endpoints. Virtual lines assume a fixed side view and uniform scale. Treat all resulting speeds as approximate. A phone image alone cannot establish absolute distance.
- Compare video and stopwatch times using the same start and finish conventions. Each measures something slightly different if the operator starts late. A stopwatch cannot validate contact or flight times. See [metrics](docs/METRICS.md) and [validation](docs/DELIVERY.md).
- Try **Scan splits** after marking the start and setting lines. Review every suggestion. For optional local pose analysis, follow [the desktop guide](pose/README.md). No model runs on phone uploads by default.

## Privacy in this preview

Use synthetic or authorized adult test footage only. This preview has no individual account security. Family view demonstrates the layout. Anyone with access to this browser profile can view the local data. Film defaults to session use. Optional saved clips expire on a subsequent visit. Saved marks and profiles remain until deleted or browser data is cleared. Downloaded reports and JSON must be protected and deleted separately. Avoid names in file paths. The preview does not upload selected clips, notify families or publish scores.

## Developer entry point

Give Claude this whole extracted project and [CLAUDE.md](CLAUDE.md). The source of truth lives in `src/` and `assets/`. The generated HTML can be recreated with `node build.mjs`. Preserve the Inter font license when distributing. No model weights, customer records, external credentials, or website database exports are included.
