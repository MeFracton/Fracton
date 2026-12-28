"""Package the source with the recorded screens and the app's visual assets."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

Path('output').mkdir(exist_ok=True)
with ZipFile('output/Fracton-Showcase-v3-Source.zip','w',compression=ZIP_DEFLATED) as z:
    for f in Path('.').iterdir():
        if f.is_file() and f.suffix in ('.md','.py','.js','.mjs','.glsl','.txt','.json'):
            z.write(f, 'showcase/'+f.name)
    z.write('system-bar.png','showcase/system-bar.png')
    for f in Path('work/takes').iterdir():
        z.write(f,'showcase/'+f.as_posix())
    app=Path('../fracton-site')
    iris=app/'public/images/landing/hero-eye.webp'
    z.write(iris,iris.relative_to('..'))
    fonts=app/'node_modules/@fontsource'
    for family,faces in [
        ('eb-garamond',['latin-600-italic','greek-600-italic']),
        ('ibm-plex-serif',['latin-500-normal']),
        ('ibm-plex-sans',['latin-400-normal','latin-600-normal']),
        ('ibm-plex-mono',['latin-500-normal'])]:
        folder=fonts/family
        for f in [folder/'LICENSE']+[folder/'files'/f'{family}-{face}.woff' for face in faces]:
            z.write(f,f.relative_to('..'))

