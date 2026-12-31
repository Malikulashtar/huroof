import warnings;warnings.filterwarnings('ignore')
import fitz,glob,json,os
S=os.environ['WORK']+'/';os.makedirs(S+'raw',exist_ok=True);m=[]
for f in sorted(glob.glob(S+'in/*.pdf')):
    for i,p in enumerate(fitz.open(f)):
        x=p.get_pixmap(dpi=300,colorspace=fitz.csGRAY);k=f.split('/')[-1][:4]+'_%d'%i;open(S+'raw/'+k,'wb').write(x.samples);m.append([k,x.width,x.height])
json.dump(m,open(S+'raw/index.json','w'));print(m[:3],len(m))
