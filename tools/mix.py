import argparse, subprocess, tempfile
from pathlib import Path
p=argparse.ArgumentParser(description='Build an Asterisk-compatible hold loop from licensed music and a recorded promotion.')
p.add_argument('music');p.add_argument('promotion');p.add_argument('output');a=p.parse_args()
subprocess.run(['ffmpeg','-y','-i',a.music,'-i',a.promotion,'-filter_complex','[0:a]aformat=sample_rates=48000:channel_layouts=mono,volume=0.18[m];[1:a]aformat=sample_rates=48000:channel_layouts=mono,volume=0.85,adelay=5000:all=1[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.85[out]','-map','[out]','-ar','8000','-ac','1','-c:a','pcm_s16le',a.output],check=True)
