"""Rebuild the original Skyvale hicolor artwork with Python and Pillow."""
from PIL import Image, ImageDraw
from pathlib import Path

icon = Image.new('RGBA',(64,64))
draw = ImageDraw.Draw(icon)
def poly(points,color): draw.polygon(points,'#'+color)
def box(x,y,w,h,color): draw.rectangle((x,y,x+w-1,y+h-1),'#'+color)

# Stepped enamel backing with an evening sky.
for y in range(1,63):
    x = [10,7,5,4,3,3,2,2,2][min(min(y,63-y)-1,8)]
    box(x,y,64-2*x,1,'101e36')
    if 3<=y<=59:
        c = ['3578b7','319fc5','48bddd','80d9df','a3ece5','61b5d7','4281af','315e94','2a4475','26355c','233054']
        box(x+2,y,60-2*x,1,c[min((y-3)//5,len(c)-1)])
box(11,2,42,1,'65c2ea');box(14,3,36,1,'60d6fa')
for r,c in [(9,'ff9d30'),(8,'ffc843'),(6,'fff584')]:
    box(44-r,14-r+3,2*r+1,2*r-5,c);box(44-r+3,14-r,2*r-5,2*r+1,c)
    box(44-r+1,14-r+1,2*r-1,2*r-1,c)
for x,y in [(6,19),(43,23),(12,10)]:
    box(x,y,13,2,'dcffff');box(x+4,y-2,6,2,'effff5');box(x+6,y-3,3,1,'effff5')
poly([(5,32),(5,27),(12,23),(19,31),(29,16),(32,16),(44,30),(53,25),(58,27),(58,36)],'5175a0')
poly([(24,23),(29,16),(32,16),(37,23),(32,21),(30,23),(28,21)],'efecff')
poly([(5,31),(31,19),(58,31),(58,38),(51,42),(51,46),(43,50),(39,55),(32,59),(23,54),(22,51),(14,47),(14,43),(6,39)],'152339')
poly([(8,33),(32,40),(31,55),(24,51),(24,48),(16,45),(16,41),(8,37)],'925443')
poly([(31,39),(56,33),(56,37),(49,40),(49,44),(43,47),(41,46),(41,51),(33,55),(31,55)],'583b46')
for x,y,w,h,c in [(11,36,4,3,'e58e52'),(16,38,5,4,'c3784c'),(21,43,6,3,'bc704d'),(25,47,4,4,'704044'),(36,46,3,4,'794749'),(46,39,4,4,'96543e'),(42,43,4,3,'3c3548')]:box(x,y,w,h,c)
poly([(7,30),(33,21),(56,31),(56,35),(31,46),(7,35)],'28794d')
poly([(7,31),(33,20),(56,31),(31,42)],'81d42a')
poly([(7,31),(30,40),(32,42),(30,43),(7,33)],'ceef4e')
poly([(31,41),(56,30),(56,32),(31,43)],'55bc39')
for x,y in [(16,32),(22,35),(32,32),(47,29)]:box(x,y,3,1,'cbf050')
for x,y,s in [(17,29,1),(43,30,1),(28,32,2)]:
    box(x-s,y-7*s,2*s+1,7*s+1,'37293a');box(x-s,y-3*s,s,3*s+1,'c67133')
    for h,r in [(3,5),(6,4),(9,3)]:
        j=y-h*s
        for i in range(r+1):
            box(x-i*s,j-(r-i)*s,2*i*s+1,s+1,'133543')
            if i>0:
                box(x-i*s+1,j-(r-i)*s,2*i*s-1,s,'10835b')
                box(x-i*s+1,j-(r-i)*s,i*s,s,'18bf60')
                box(x-i*s+1,j-(r-i)*s,s,1,'aeef4c')
poly([(31,29),(37,29),(35,32),(41,35),(38,39),(37,54),(33,57),(29,54),(29,41),(34,36),(29,33)],'0666ad')
poly([(31,29),(36,29),(34,32),(39,35),(36,39),(35,54),(32,56),(30,54),(30,41),(35,36),(30,33)],'39e4f5')
box(33,41,3,11,'18a1ef');box(30,41,2,10,'b2ffff');box(34,37,3,2,'ceffff');box(32,33,3,1,'e1ffff')
for x,y,w in [(23,54,5),(29,55,4),(34,55,6),(30,57,7)]:box(x,y,w,2,'9ff8ff')
for x,y in [(12,14),(51,44),(15,49),(42,53)]:
    box(x-1,y,3,1,'fff8bd');box(x,y-2,1,5,'fff8bd')
root=Path(__file__).resolve().parents[1]/'desktop'/'assets'
root.mkdir(parents=True,exist_ok=True)
for size in (16,32,48,64,128,256,512):
    scaled=icon.resize((size,size),Image.Resampling.NEAREST if size>=64 else Image.Resampling.LANCZOS)
    scaled.save(root/('skyvale.png' if size==512 else f'{size}.png'),optimize=True)
print('Linux launcher icons:',root,'(16–512 px)')
