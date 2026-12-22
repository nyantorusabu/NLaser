"""Inspect actual downloaded WebM (no browser instrumentation or uploader). Requires ffmpeg, numpy, scipy."""
from pathlib import Path
from collections import Counter
import argparse, io, json, subprocess, struct
import numpy as np
from scipy import signal
from scipy.io import wavfile
parser=argparse.ArgumentParser()
parser.add_argument('evidence',type=Path)
parser.add_argument('--bank',type=Path,required=True)
parser.add_argument('--inspect',action='store_true')
parser.add_argument('--one',help='decode one named downloaded file, e.g., for isolated negative controls')
a=parser.parse_args()
def run(cmd):return subprocess.check_output(cmd)
def probe(file,*switches):return json.loads(run(['ffprobe','-v','error',*switches,'-of','json',str(file)]))
def ff(file,*switches):return run(['ffmpeg','-v','error','-threads','1','-filter_threads','1','-i',str(file),*switches,'-'])
def check(b,msg):
 if not b and not a.inspect:raise AssertionError(msg)
 if not b:print('DIAGNOSTIC',msg)
def inspect(item):
 file=a.evidence/item['name'];metadata=probe(file,'-show_format','-show_streams')
 typ=file.read_bytes()[:64];check(typ.startswith(bytes.fromhex('1a45dfa3')) and b'webm' in typ,'WebM DocType missing')
 video,audio=sorted(metadata['streams'],key=lambda x:x['codec_type'],reverse=True)
 check([video['codec_name'],audio['codec_name']]==['vp8','opus'],'codecs')
 check(int(audio['sample_rate'])==48000 and audio['channels']==2,'audio format')
 vh=item['viewport'];expect_w=2*int(vh['width']/vh['height']*item['height']/2+.5)
 check((video['height'],video['width'])==(item['height'],expect_w),f'dimensions {(video["width"],video["height"])} != {(expect_w,item["height"])}')
 duration=float(metadata['format']['duration'])
 check(abs(duration-item['logicalEndSec'])<.006,f'logical end {duration} vs {item["logicalEndSec"]}')
 vframes=probe(file,'-select_streams','v','-show_frames','-show_entries','frame=best_effort_timestamp_time')['frames']
 vtime=np.array([float(x['best_effort_timestamp_time']) for x in vframes])
 dt=np.diff(vtime);effective_fps=(len(vtime)-1)/(vtime[-1]-vtime[0])
 check(len(vtime)>25 and np.min(dt)>0 and effective_fps>=29 and np.percentile(dt,95)<.036 and max(dt)<.041,f'frame continuity: {effective_fps=} p95={np.percentile(dt,95)} max={max(dt)}')
 # Restore exact audio sample-to-container PTS relation, including Opus pre-skip, instead of guessing from packet counts.
 frames=probe(file,'-select_streams','a','-show_frames','-show_entries','frame=best_effort_timestamp_time,nb_samples')['frames']
 ap=np.cumsum([0]+[int(x['nb_samples']) for x in frames])
 def pts(sec):
  sample=sec*48000;idx=min(len(frames)-1,max(0,np.searchsorted(ap,sample,side='right')-1))
  return float(frames[idx]['best_effort_timestamp_time'])+(sample-ap[idx])/48000
 rate=12000
 wave=np.frombuffer(ff(file,'-vn','-ac','1','-ar',str(rate),'-f','f32le'),dtype='<f4').astype(float)
 # Original's actual tap is compared against its decoded Opus waveform; highpass removes the generated music tone.
 bank=a.bank.read_bytes();length=int.from_bytes(bank[4:8],'little');sr,raw=wavfile.read(io.BytesIO(bank[16:16+length]))
 ref=raw.astype(float)/max(abs(float(np.iinfo(raw.dtype).min)),1) if raw.dtype.kind in 'iu' else raw.astype(float)
 if ref.ndim==2:ref=np.mean(ref,axis=1)
 from math import gcd
 g=gcd(sr,rate);ref=signal.resample_poly(ref,rate//g,sr//g)
 sos=signal.butter(4,600,fs=rate,btype='highpass',output='sos')
 hp=signal.sosfilt(sos,wave);rh=signal.sosfilt(sos,ref);window=len(rh)
 corr=signal.correlate(hp,rh,mode='valid',method='fft')
 rms=signal.fftconvolve(hp**2,np.ones(window),mode='valid');refenergy=float(rh@rh)
 coeff=corr/np.sqrt(np.maximum(rms,1e-11)*refenergy);amp=corr/refenergy
 # Identify tap onsets without deriving their values from expected event times.
 peaks,_=signal.find_peaks(np.where(amp>.025,coeff,0),height=.65,distance=round(rate*.3))
 detected=[pts(i/rate) for i in peaks]
 check(len(peaks)==2,f'expected only 2 recorded note sounds, found {detected}')
 # 220 Hz basis estimates the onset of the music independently.
 w=round(rate*.035);pos=np.arange(0,len(wave)-w,rate//500)
 e=np.exp(-2j*np.pi*220*np.arange(w)/rate)*np.hanning(w)
 tone=np.array([2*abs(wave[i:i+w]@e)/np.hanning(w).sum() for i in pos])
 strong=np.where(tone>.035)[0]
 check(len(strong)>30,'no independent music waveform')
 onset=pts((pos[strong[0]]+w*.5)/rate) if len(strong) else -99
 check(abs(onset-1)<.035,'recording onset, expected logical 1sec: '+str(onset))
 for actual,delta in zip(detected,[.91,1.91]):check(abs((actual-onset)-delta)<.025,'decoded hit compared with music onset')
 check(np.max(abs(wave[:int(.8*rate)]))<.012,'initial countdown leaked into replay')
 # Each extracted picture is a decoded frame, not a recorder/canvas state.
 wv=256 if vh['width']>=vh['height'] else 160;hv=round(wv*video['height']/video['width']/2)*2
 pictures=np.frombuffer(ff(file,'-an','-vf',f'scale={wv}:{hv}','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24'),dtype=np.uint8).reshape(-1,hv,wv,3)
 check(len(pictures)==len(vtime),'video decode/frame PTS disagree')
 change=np.mean(np.abs(np.diff(pictures.astype(np.int16),axis=0)),axis=(1,2,3))
 check(np.sum(change>.01)>15,'no moving game picture')
 # Actual chart background switches white→green-grey precisely at beat4; natural hit on lane 1 removes its magenta note.
 sample=np.median(pictures[:,4:12,5:18,:],axis=(1,2))
 colored=np.where(np.max(np.abs(sample-np.array([128,192,190])),axis=1)<20)[0]
 if not len(colored):colored=np.where((sample[:,0]<180)&(sample[:,1]<234)&(sample[:,1]>140)&(sample[:,2]>140))[0]
 check(len(colored)>0,'authored beat4 color marker missing')
 marker=vtime[colored[0]] if len(colored) else -99
 mag=(pictures[:,:,:,0]>135)&(pictures[:,:,:,2]>135)&(pictures[:,:,:,1]<110)&(pictures[:,:,:,0].astype(float)-pictures[:,:,:,1]>65)&(pictures[:,:,:,2].astype(float)-pictures[:,:,:,1]>65)
 # Locate the gray horizontal judgement line from a prior picture, not from camera geometry.
 # Camera has two horizontal rails; the lower full-width gray band is the tappable ground line.
 r=pictures[np.argmin(abs(vtime-1.8))].astype(float)
 gray=(np.max(np.abs(r-204),axis=-1)<18)[:,int(wv*.21):int(wv*.79)].mean(axis=1)
 ys=np.where((gray>.45)&(np.arange(hv)>hv*.48))[0];check(len(ys)>0,'visible judgement line missing')
 line=float(ys[-1]) if len(ys) else hv
 if len(ys):
  lo=int(line)
  while lo>0 and gray[lo-1]>.45:lo-=1
  line=(line+lo)/2
 # Follow the authored magenta tap down lane 1, not the background marker.
 ptsNote=[]
 for i in np.where((vtime>1.80)&(vtime<2.22))[0]:
  yy,xx=np.where(mag[i,:,0:wv//2-2])
  if len(yy)>=3:ptsNote.append((vtime[i],float(np.median(yy))))
 check(len(ptsNote)>=2,'first visible magenta note is absent')
 crosses=next((j for j,p in enumerate(ptsNote) if p[1]>=line and j),None)
 pair=ptsNote[crosses-1:crosses+1] if crosses else ptsNote[-2:]
 crossing=None
 if len(pair)==2 and pair[1][1]>pair[0][1]:
  (ta,ya),(tb,yb)=pair;crossing=ta+(tb-ta)*(line-ya)/(yb-ya)
 check(crossing is not None and abs(crossing-2)<.045 and crossing-pair[-1][0]<=.075,'approaching tap vs screen judgement line')
 before=ptsNote[-1][0] if ptsNote else None
 after=vtime[np.searchsorted(vtime,before)+1] if before is not None and np.searchsorted(vtime,before)+1<len(vtime) else None
 # A late input can occur after the face has already left a short viewport, so
 # disappearance alone is not evidence of a hit. Record it as visual context only.
 check(abs(marker-2)<.036,'beat marker departed from chart time by '+str(marker-2))
 check(bool(detected) and crossing is not None and abs((crossing-detected[0])-.09)<.045,'decoded tap sound vs note reaching the line')
 return dict(file=file.name,container='WebM',v='VP8',a='Opus 48000 stereo',width=video['width'],height=video['height'],duration=duration,expectedDuration=item['logicalEndSec'],frames=len(vtime),changingFrames=int(np.sum(change>.01)),effectiveFPS=round(effective_fps,2),maxFrameGapMs=round(max(dt)*1000,1),p95FrameGapMs=round(np.percentile(dt,95)*1000,1),musicOnset=round(onset,4),bankMatches=[dict(time=round(z,4),correlation=round(float(coeff[i]),3),amplitude=round(float(amp[i]),3)) for z,i in zip(detected,peaks)],firstNoteLastVisible=before,firstFrameAfter=after,firstInput=item['firstPressMs'],beat4ColorAt=marker,noteAtJudgementLine=round(crossing,4) if crossing is not None else None,lineMethod="observed crossing" if crosses else "last approach extrapolated",firstHitToLineMs=round((crossing-detected[0])*1000,1) if crossing is not None and detected else None,firstHitToColorMs=round((marker-detected[0])*1000,1) if len(detected) else None)
results=[]
for ui in sorted(a.evidence.glob('*-ui.json')):
 for item in json.loads(ui.read_text())['exports']:
  if item.get('name') and (not a.one or a.one==item['name']):
   r=inspect(item);results.append(r);print(json.dumps(r))
print('Decoded files:',len(results))
if not a.inspect:
 assert len(results)==(1 if a.one else 6),'Missing requested output(s)'
 if not a.one:(a.evidence/'decoded.json').write_text(json.dumps(results,indent=2))
