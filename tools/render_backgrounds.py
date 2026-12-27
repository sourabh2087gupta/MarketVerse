"""Render the two original seamless, silent background films locally.
Install numpy, opencv-python-headless and imageio-ffmpeg as build-only tools.
Run from the project root with --preview for sample frames.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import cv2 as cv
import imageio_ffmpeg
import numpy as np

cv.setNumThreads(3)
DEST = Path("public/media")
DEST.mkdir(exist_ok=True)
W,H = (1280,720) if "--dashboard" in sys.argv else (1600,900)
FPS=24
TAU=math.tau
X,Y=np.meshgrid(np.arange(W,dtype="f"),np.arange(H,dtype="f"))
rng=np.random.default_rng(242)

# All frame buffers use RGB.
def shade(a,rgb):
    return cv.merge([a*c for c in rgb])


def bloom(a,sigma):
    small=cv.resize(a,(W//4,H//4),interpolation=cv.INTER_AREA)
    return cv.resize(cv.GaussianBlur(small,(0,0),sigma/4),(W,H),interpolation=cv.INTER_LINEAR)


def flare(img,x,y,r,rgb):
    x,y=int(x),int(y)
    x0,x1=max(0,x-r),min(W,x+r+1)
    y0,y1=max(0,y-r),min(H,y+r+1)
    if x0>=x1 or y0>=y1:
        return
    d=((X[y0:y1,x0:x1]-x)**2+(Y[y0:y1,x0:x1]-y)**2)/(r*r)
    img[y0:y1,x0:x1]+=shade(np.maximum(0,1-d)**3/(1+24*d),rgb)


def stroke(img,x,y,col,width=1):
    path=np.column_stack((x,y))*16
    cv.polylines(img,[path.astype(np.int32)],False,col,width,cv.LINE_AA,4)


def noise(w,h,size):
    return cv.resize(rng.normal(size=(h//size,w//size)).astype("f"),(w,h),interpolation=cv.INTER_CUBIC)


def globe_texture():
    w,h=5400,2700
    land=np.zeros((h,w),np.uint8)
    for f in json.loads(Path("public/land.json").read_bytes())["features"]:
        geom=f["geometry"]
        for shape in ([geom["coordinates"]] if geom["type"]=="Polygon" else geom["coordinates"]):
            loops=[((np.array(r)*[1,-1]+[180,90])*(w/360)).astype(np.int32) for r in shape]
            cv.fillPoly(land,loops,255)
    atlas=land.astype("f")/255
    coast=cv.dilate(land,np.ones((4,4),np.uint8))-cv.erode(land,np.ones((4,4),np.uint8))
    fields=sum(noise(w,h,s)*weight for s,weight in [(150,.4),(53,.28),(18,.19),(6,.13),(2,.08)])
    clouds=np.maximum(0,fields+.23)**2
    light=np.zeros((h,w),np.float32)
    # Stylized coastal light clusters, decorative and unrelated to prices.
    for i in range(4800):
        x,y=rng.integers(0,w),rng.integers(h//6,2*h//3)
        if not land[y,x]:
            continue
        radius=rng.uniform(2,32)
        n=int(3*radius)
        xx=(x+rng.normal(0,radius,n)).astype(int)%w
        yy=(y+rng.normal(0,radius*.55,n)).astype(int)
        light[yy,xx]=rng.random(n)**2*240
    light*=atlas
    light+=cv.GaussianBlur(light,(0,0),2.5)*4
    relief=atlas*(.62+fields*.38)+coast.astype("f")/410
    texture=shade(relief,(5,27,43))+shade(light,(.96,.76,.48))+shade(clouds,(24,56,79))
    return texture.clip(0,255).astype("uint8")


def orbit():
    texture=globe_texture()
    # Orthographic projection over a blue atmospheric limb.
    cx,cy,radius=1315,1530,1380
    u=(X-cx)/radius
    v=(cy-Y)/radius
    z=np.sqrt(np.maximum(0,1-u*u-v*v))
    tilt=math.radians(-14)
    lat=np.arcsin(np.clip(v*math.cos(tilt)+z*math.sin(tilt),-1,1))
    lon=np.arctan2(u,z*math.cos(tilt)-v*math.sin(tilt))
    mx=(lon/TAU+.5)*texture.shape[1]
    my=(.5-lat/math.pi)*texture.shape[0]
    dist=(np.sqrt(u*u+v*v)-1)*radius
    inside=np.clip(-dist*.25,0,1)
    edge=np.abs(dist)
    night=shade(inside,(1,8,18))
    ocean=shade(np.exp(-edge/105),(0,28,70))+shade(np.exp(-edge/21),(4,58,106))
    rim=shade(np.exp(-edge/3.3),(80,158,180))+shade(np.exp(-edge/48),(0,30,48))
    orbitbase=night+ocean+rim
    strength=inside*(.82+.32*np.cos(X/205))*np.clip((H-Y)/365,.16,1)
    stars=np.zeros((H,W,3),np.float32)
    for _ in range(2500):
        x,y=rng.integers(0,W),rng.integers(0,H)
        if dist[y,x]>0:
            b=12+140*rng.random()**4
            stars[y,x]=[.65*b,.85*b,b]
            if b>121:
                flare(stars,x,y,6,(17,48,63))
    traces=[]
    for j in range(9):
        t=np.linspace(0,1,600,dtype="f")
        xx=340+108*j+1120*t
        yy=cy-np.sqrt(np.maximum(0,radius**2-(xx-cx)**2))
        yy+=55+100*rng.random()-(85+165*rng.random())*np.sin(t*math.pi)
        traces.append((xx,yy,rng.random(),1+j%2))
    def frame(a):
        view=cv.remap(texture,mx+1280+164*math.sin(a),my,cv.INTER_LINEAR,borderMode=cv.BORDER_WRAP)
        result=orbitbase+view*strength[:,:,None]
        # Light sweeps along the curved horizon.
        sx=875+135*math.sin(a+.3)
        sy=cy-math.sqrt(radius**2-(sx-cx)**2)
        tint=np.exp(-((X-sx)/245)**2)*np.exp(-edge/62)
        result+=shade(tint,(0,115,64))
        flare(result,sx,sy,225,(76,178,144))
        flare(result,sx,sy,50,(218,248,219))
        streak=np.exp(-np.abs(Y-sy)/2.8)*np.exp(-np.abs(X-sx)/101)
        result+=shade(streak,(61,125,103))
        layer=np.zeros((H,W,3),np.uint8)
        for x,y,offset,velocity in traces:
            stroke(layer,x,y,(7,36,56))
            k=int(((a/TAU*velocity+offset)%1)*len(x))
            gain=math.sin(k/len(x)*math.pi)**2
            for j in range(5):
                m=max(0,k-14*(j+1))
                n=max(0,k-14*j+1)
                b=(5-j)*gain
                if n>m:stroke(layer,x[m:n],y[m:n],(10*b,36*b,39*b))
            flare(result,x[k],y[k],23,(72*gain,198*gain,220*gain))
        result+=layer
        delta=(12*math.cos(a),17*math.sin(a))
        result=cv.warpAffine(result,np.array([[1,0,delta[0]],[0,1,delta[1]]],dtype="f"),(W,H),borderMode=cv.BORDER_REFLECT)
        result+=stars*(.74+.25*math.sin(a*2))
        return result
    return frame


def current():
    # Two flowing sheets of luminous filaments with staggered travelling pulses.
    x=np.linspace(-.03,1.03,740,dtype="f")
    xx=x*W
    px,py=rng.random((2,1400))
    phase=rng.random(1400)*TAU
    base=shade(np.exp(-((X-W*.61)/(W*.44))**2-((Y-H*.16)/(H*.65))**2),(2,20,39))
    base+=shade(np.exp(-((X-W*.02)/(W*.3))**2-((Y-H*.84)/(H*.57))**2),(0,19,26))
    def frame(a):
        film=base.copy()
        # Make subpixel threads with antialiased line primitives and additive compositing.
        for layer,count in enumerate((55,80,42)):
            ink=np.zeros((H,W,3),np.uint8)
            for i in range(count):
                d=i/(count-1)
                if layer==0:
                    y=.31+.26*np.sin(x*5.8+a+.83*d)+.16*np.cos(x*9.3-a+d*2.8)+.17*d
                    color=(15,85,170)
                elif layer==1:
                    y=.27+.28*np.sin(x*5.65-a+.35*d)+.085*np.cos(10*x+a+2*d)+.16*d
                    color=(21,168,151)
                else:
                    y=.84+.14*np.sin(6*x+2*a+.57*d)+.14*np.cos(10*x-a+1.8*d)+.16*d
                    color=(21,108,139)
                power=(.34+.66*(1-d)**2)*(.65+.35*math.cos(i*.64+a))
                stroke(ink,xx,y*H,tuple(c*power for c in color))
                if i%9==2:
                    idx=int((a/TAU*(1+i%2)+i*.376+layer*.28)%1*len(x))
                    pulse=math.sin(idx/len(x)*math.pi)**.6
                    flare(film,xx[idx],y[idx]*H,28,tuple(c*1.65*pulse for c in color))
                    flare(film,xx[idx],y[idx]*H,6,(123*pulse,215*pulse,210*pulse))
            haze=bloom(ink.astype("f"),16)
            cv.addWeighted(film,1,ink,.76,0,dst=film,dtype=cv.CV_32F)
            cv.addWeighted(film,1,haze,1.3,0,dst=film)
            cv.addWeighted(film,1,bloom(haze,50),1.85,0,dst=film)
        light=(.5+.5*np.sin(phase+a*2))**2
        x0=(px*W+35*np.sin(a+phase)).astype(int)%W
        y0=(py*H+42*np.cos(a+px*5)).astype(int)%H
        film[y0,x0]+=light[:,None]*[55,151,187]
        return film
    return frame


def render(name,factory,seconds):
    scene=factory()
    frames=seconds*FPS
    if "--preview" in sys.argv:
        for k in range(3):
            rgb=scene(TAU*k/3).clip(0,255).astype("uint8")
            cv.imwrite(f".cache/{name}{k}.jpg",cv.resize(rgb[:,:,::-1],(960,540)))
        return
    output=Path(".cache")/(name+".mp4")
    output.parent.mkdir(exist_ok=True)
    command=[imageio_ffmpeg.get_ffmpeg_exe(),"-v","error","-y","-f","rawvideo","-pix_fmt","rgb24",
             "-s",f"{W}x{H}","-r",str(FPS),"-i","pipe:0","-an","-c:v","libx264","-threads","3",
             "-preset","veryfast","-crf","20","-pix_fmt","yuv420p","-movflags","+faststart",str(output)]
    with subprocess.Popen(command,stdin=subprocess.PIPE) as encoder:
        for i in range(frames):
            rgb=scene(TAU*i/frames).clip(0,255).astype("uint8")
            if not i:
                cv.imwrite(str(output.with_suffix(".jpg")),rgb[:,:,::-1],[cv.IMWRITE_JPEG_QUALITY,92])
            encoder.stdin.write(rgb.tobytes())
            if i%96==0:print(name,i,"/",frames,flush=True)
        encoder.stdin.close()
        if encoder.wait():raise RuntimeError("Video encoding failed")
    if imageio_ffmpeg.count_frames_and_secs(str(output))[0]!=frames:
        raise RuntimeError("Incomplete video")
    print(name,output.stat().st_size,flush=True)
    for part in (output,output.with_suffix(".jpg")):
        part.replace(DEST/part.name)


if __name__=="__main__":
    if "--dashboard" not in sys.argv:render("orbit-rise",orbit,18)
    if "--intro" not in sys.argv:render("tidal-flow",current,14)
