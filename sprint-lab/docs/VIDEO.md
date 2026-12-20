# Working with sprint video

## Record and load a clip

1. Choose the original MP4 or MOV from the camera if possible. Keep the original and use a short copy for analysis when the full recording is long.
2. Confirm the camera recording mode, such as 120 or 240 frames per second. Look up the mode on the camera or in the original clip's information.
3. Load the clip and check the playback FPS and timing warnings. Pause the video and step around an obvious event to check that successive steps land on distinct images.
4. Confirm contact and takeoff against the displayed frames. If the source has duplicate or missing images, choose a better export or retain the uncertainty in the measurement.

The capture FPS describes how often the camera exposed a frame. The playback FPS describes how the saved file presents frames. For example, a 240 FPS recording exported to a 30 FPS timeline can preserve all images and play eight times slower. If it preserves one image per exposure, 12 recorded frame intervals span 0.050 seconds in the sprint. A 30 FPS export may also discard images or add duplicates. Check the source and export settings before using the recording FPS to time the exported frames.

A varying playback cadence means the file has unequal presentation intervals. The media parser can inspect its presentation timestamps. The review screen rejects detected variable-rate files to protect the fixed-FPS math. If the capture was also variable or the export changed the frame sequence, check any duration you calculate from a single capture FPS against the original recording.

## Browser playback

H.264 video in MP4 is broadly playable. A MOV container can contain several codecs, and HEVC, ProRes, or other codec support depends on the browser and operating system. If metadata appears but there is no playable picture, try another browser or make a compatible copy. Very high FPS and long gaps between keyframes can make seeks slower. Real-time playback can skip visible frames while a paused seek can still decode individual frames.

The inspector reads container metadata from the chosen file in the browser. It uses the selected video track's sample durations, composition offsets, and edit list when available. Fragmented MP4 files, unsupported edit lists, incomplete metadata, or large timing tables can leave exact frame positions unavailable. An explicit playback FPS supplies an estimate in those cases. Enter a rate you can verify and review the results before using them for timing.

Phone players can apply slow-motion choices that other players handle differently. For a file that signals slow-motion playback, check the source capture rate and examine how the saved copy plays before marking events. An export from the phone player can carry the desired slow-motion edit by changing timestamps, but doing so can also resample the video.

## Make a compatible copy with FFmpeg

Use this command with a recent FFmpeg build that includes libx264. It copies the source metadata where the output container supports it and retains incoming frame timestamps through the encoder. The output uses H.264 and a broadly compatible pixel format.

```sh
ffmpeg -i input.MOV -map 0:v:0 -map '0:a?' -map_metadata 0 \
  -c:v libx264 -crf 18 -pix_fmt yuv420p \
  -fps_mode passthrough -enc_time_base:v -1 -c:a aac \
  -movflags +faststart+use_metadata_tags compatible.mp4
```

Keep the original for reference. Avoid adding an output `-r` flag or an FPS filter when you need the original sequence of images. Compare the original and copy for frame count, timestamp spacing, and the visible sequence around contact and takeoff. Conversion can normalize timing or change how player-specific metadata is handled.

```sh
ffprobe -v error -select_streams v:0 -count_frames \
  -show_entries stream=codec_name,avg_frame_rate,nb_frames,nb_read_frames,duration \
  -of default=noprint_wrappers=1 input.MOV

ffprobe -v error -select_streams v:0 -show_frames \
  -show_entries frame=best_effort_timestamp_time -of csv=p=0 compatible.mp4
```

Run the same commands on both files to compare. The average frame rate in FFprobe is read from the file's playback timeline. Confirm the camera FPS separately.

## Module verification

Run `node --test tests/media.test.cjs` from the project directory. Tests generate their clips locally when FFmpeg is installed. They cover a fractional MP4 rate, high-rate MOV camera tags, variable presentation timestamps, leading empty edits, fragmented and invalid files, and step targets within adjacent frame intervals.
