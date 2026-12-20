"""Make a silent H.264 compatibility copy and verify relative presentation times."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

def probe(path):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
           "-show_entries", "frame=best_effort_timestamp_time", "-of", "json", str(path)]
    rows = json.loads(subprocess.check_output(cmd))["frames"]
    pts = [float(f["best_effort_timestamp_time"]) for f in rows]
    if len(pts)<2 or any(b<=a for a,b in zip(pts,pts[1:])):
        raise ValueError("Source needs an ordered frame sequence.")
    return [p-pts[0] for p in pts]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    src,out=args.source.resolve(),args.output.resolve()
    if not src.is_file() or out.exists() or out.suffix.lower()!=".mp4":
        parser.error("Choose an existing local source and a new .mp4 filename.")
    times=probe(src)
    with tempfile.TemporaryDirectory(dir=out.parent) as d:
        work=Path(d)/"copy.mp4"
        subprocess.run(["ffmpeg","-loglevel","error","-nostdin","-n","-i",str(src),"-map","0:v:0",
                        "-map_metadata","-1","-map_chapters","-1","-an","-c:v","libx264",
                        "-crf","18","-pix_fmt","yuv420p","-fps_mode","passthrough","-enc_time_base:v","-1",
                        "-movflags","+faststart",str(work)],check=True)
        check=probe(work)
        if len(check)!=len(times) or max(abs(a-b) for a,b in zip(check,times))>.0001:
            raise ValueError("Frame count or timing changed. Output rejected.")
        with out.open("xb") as dest, work.open("rb") as source:
            import shutil
            shutil.copyfileobj(source,dest)
        print(f"{len(times)} frames verified within 0.1 ms of relative source timestamps.")
        print(f"{out.stat().st_size/1048576:.2f} MiB. Record camera FPS separately. Check feet and orientation visually.")
if __name__=="__main__":
    main()

