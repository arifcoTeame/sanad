#!/usr/bin/env bash
# يبني Sanad_Demo.mp4: مقدمة + تسجيل سَنَد + خاتمة، مع أصوات الكتابة والنقر.
# المتطلبات: Node 18+، وPython 3 مع playwright وnumpy وscipy، وffmpeg.
set -e
cd "$(dirname "$0")"
node ../build.js
python3 record_demo.py
python3 record_cards.py
I=$(ls raw_intro/*.webm); O=$(ls raw_outro/*.webm); D=$(ls raw_demo/*.webm)
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$D")
TOTAL=$(python3 -c "print(5.4+$DUR+6)")
python3 make_sfx.py 5.4 "$TOTAL"
ffmpeg -y -loglevel error -ss 0.35 -i "$I" -i "$D" -ss 0.35 -i "$O" -i sfx.wav -filter_complex "\
[0:v]fps=25,scale=1440:860,setsar=1,trim=duration=5.4,setpts=PTS-STARTPTS,fade=t=out:st=4.9:d=0.5[a];\
[1:v]fps=25,scale=1440:860,setsar=1,setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.4[b];\
[2:v]fps=25,scale=1440:860,setsar=1,trim=duration=6,setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.5,fade=t=out:st=5.4:d=0.6[c];\
[a][b][c]concat=n=3:v=1:a=0[v]" -map "[v]" -map 3:a -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p -c:a aac -b:a 128k -shortest -movflags +faststart Sanad_Demo.mp4
echo "video/Sanad_Demo.mp4"
