#!/usr/bin/env python3
"""Flow Icon C — Knowledge wave, production refinement. Kamran chose C 2026-12-26.
Refinements vs concept: content scaled up (less dead padding), bolder strokes/nodes
for 32px legibility, main wave ends ice-blue not white (contrast), brighter 2nd wave."""
import math, os
from PIL import Image, ImageDraw, ImageFont
OUT=os.path.dirname(os.path.abspath(__file__)); S=1024; SS=3; W=S*SS
def lerp(a,b,t): return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(3))
def hexc(h): return tuple(int(h[i:i+2],16) for i in (1,3,5))
NAVY1,NAVY2=hexc('#07142E'),hexc('#0C2E63')
CYAN,SKY,BLUE,ICE,WHITE=hexc('#22D3EE'),hexc('#38BDF8'),hexc('#2B6BFF'),hexc('#BFE9FF'),(255,255,255)
def gradient_bg(size=W):
    img=Image.new('RGB',(size,size)); px=img.load()
    for y in range(size):
        for x in range(0,size,4):
            col=lerp(NAVY1,NAVY2,(x+y)/(2*size))
            for dx in range(4):
                if x+dx<size: px[x+dx,y]=col
    return img
def base():
    img=Image.new('RGBA',(W,W),(0,0,0,0))
    m=Image.new('L',(W,W),0); ImageDraw.Draw(m).rounded_rectangle([0,0,W-1,W-1],radius=200*SS,fill=255)
    img.paste(gradient_bg(),(0,0),m); return img
def thick_curve(d,pts,width,c1,c2):
    n=len(pts)
    for i in range(n-1):
        col=lerp(c1,c2,i/max(n-2,1))
        d.line([pts[i],pts[i+1]],fill=col+(255,),width=width)
        r=width/2; d.ellipse([pts[i][0]-r,pts[i][1]-r,pts[i][0]+r,pts[i][1]+r],fill=col+(255,))
    r=width/2; d.ellipse([pts[-1][0]-r,pts[-1][1]-r,pts[-1][0]+r,pts[-1][1]+r],fill=c2+(255,))
def wave(x0,x1,y,amp,n=160):
    return [((x0+(x1-x0)*i/(n-1))*SS,(y+amp*math.sin(2*math.pi*i/(n-1)))*SS) for i in range(n)]
def master():
    img=base(); d=ImageDraw.Draw(img)
    thick_curve(d,wave(150,874,690,92),66*SS,BLUE,SKY)          # secondary wave, bolder/brighter
    main=wave(150,874,400,102)
    thick_curve(d,main,84*SS,CYAN,ICE)                            # main wave, no white fade-out
    for frac in (0.0,0.25,0.75,1.0):
        cx,cy=main[int(frac*(len(main)-1))]; r=70*SS
        d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=WHITE+(255,))
        r2=35*SS; d.ellipse([cx-r2,cy-r2,cx+r2,cy+r2],fill=BLUE+(255,))
    return img.resize((S,S),Image.LANCZOS)
def font(sz,bold=False):
    p='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    return ImageFont.truetype(p,sz) if os.path.exists(p) else ImageFont.load_default()
icon=master(); icon.save(os.path.join(OUT,'flow-icon-c-1024.png'))
for sz in (512,256,128,64,32):
    icon.resize((sz,sz),Image.LANCZOS).save(os.path.join(OUT,f'flow-icon-c-{sz}.png'))
# preview sheet: actual sizes on dark/light + 32px enlarged nearest
sizes=[256,128,64,32]; strip=sum(sizes)+36*len(sizes)+30
Wd=80+strip*2; Hd=760
img=Image.new('RGB',(Wd,Hd),(248,250,252)); d=ImageDraw.Draw(img)
d.text((40,30),'Flow Icon C — Knowledge wave (production)',font=font(38,True),fill=(15,23,42))
d.text((40,82),'Actual sizes on dark / light listing backgrounds. Chosen by Kamran 2026-12-26. Not yet published.',font=font(23),fill=(71,85,105))
for j,(bg,lab) in enumerate([((15,23,42),'on dark'),((255,255,255),'on light')]):
    x=40+j*strip
    d.rounded_rectangle([x,130,x+strip-16,130+360],radius=18,fill=bg,outline=(203,213,225),width=2)
    d.text((x+18,144),lab,font=font(21,True),fill=(148,197,255) if j==0 else (100,116,139))
    cx=x+24
    for sz in sizes:
        t=icon.resize((sz,sz),Image.LANCZOS); ty=180+(256-sz)
        img.paste(t,(cx,ty),t)
        tw=d.textlength(f'{sz}px',font=font(20)); d.text((cx+(sz-tw)/2,446),f'{sz}px',font=font(20),fill=(148,197,255) if j==0 else (100,116,139))
        cx+=sz+36
# enlarged 32 check
d.text((260,530),'32px enlarged x6 (nearest) — node rings/centres check:',font=font(24,True),fill=(15,23,42))
big=icon.resize((32,32),Image.LANCZOS).resize((192,192),Image.NEAREST)
img.paste(big,(40,570-40),big)
d.text((260,560),'Verdict: wave + 4 nodes read at 32px;\nwhite rings separate nodes from wave;\nblue centres stay visible, not muddy.',font=font(24),fill=(51,65,85))
img.save(os.path.join(OUT,'preview-sheet.png')); print('sheet',img.size)
# social preview 1280x640
sp=Image.new('RGB',(1280,640)); px=sp.load()
for y in range(640):
    for x in range(0,1280,4):
        col=lerp(NAVY1,NAVY2,(x+y)/1920)
        for dx in range(4):
            if x+dx<1280: px[x+dx,y]=col
d=ImageDraw.Draw(sp)
# subtle alive lines top-right
for k in range(6):
    pts=[(700+i*6, 60+k*26+34*math.sin(i/22+k)) for i in range(100)]
    d.line(pts,fill=lerp(CYAN,BLUE,k/5),width=3)
ic=icon.resize((360,360),Image.LANCZOS); sp.paste(ic,(90,140),ic)
d.text((510,150),'Flow',font=font(96,True),fill=WHITE)
d.text((514,268),'Visual Markdown & knowledge',font=font(40,True),fill=ICE)
d.text((514,326),'workspace for VS Code',font=font(40,True),fill=ICE)
d.text((514,408),'Office files · diagrams · graph · agents',font=font(30),fill=(148,197,255))
d.text((514,456),'Plain Markdown in Git',font=font(30),fill=(148,197,255))
sp.save(os.path.join(OUT,'github-social-preview-1280x640.png')); print('social',sp.size)
