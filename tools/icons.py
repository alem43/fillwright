# Draws the Fillwright mark: ink tile, paper text line, vermilion "filled" bar.
from PIL import Image, ImageDraw
import sys
INK=(22,21,15,255); PAPER=(243,240,232,255); ACCENT=(208,32,42,255)
def mark(size, out):
    S=size*8
    im=Image.new("RGBA",(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    r=int(S*0.16)
    d.rounded_rectangle([0,0,S-1,S-1],radius=r,fill=INK)
    m=int(S*0.2)
    # paper line (label / text)
    d.rectangle([m, int(S*0.34), int(S*0.66), int(S*0.34)+int(S*0.1)], fill=PAPER)
    # field: accent filled bar
    d.rectangle([m, int(S*0.56), S-m, int(S*0.56)+int(S*0.18)], fill=ACCENT)
    im=im.resize((size,size),Image.LANCZOS)
    im.save(out)
for s in (16,32,48,128):
    mark(s,f"static/icons/icon-{s}.png")
mark(512,"static/icons/icon-512.png")
