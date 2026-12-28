from pathlib import Path
from fontTools.ttLib import TTFont
src=Path('../fracton-site/node_modules/@fontsource')
out=Path('work/fonts')
out.mkdir(parents=True,exist_ok=True)
for name,font,style in [
 ('Logo','eb-garamond','latin-600-italic'),('Symbol','eb-garamond','greek-600-italic'),
 ('Title','ibm-plex-serif','latin-500-normal'),('Body','ibm-plex-sans','latin-400-normal'),
 ('Semibold','ibm-plex-sans','latin-600-normal'),('Code','ibm-plex-mono','latin-500-normal')]:
 f=TTFont(src/font/'files'/(font+'-'+style+'.woff'))
 f.flavor=None
 f.save(out/(name+'.ttf'))
