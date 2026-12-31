# Writes the update.json that tells installed copies about a disk image:  python3 describe.py image.dmg name-on-github.dmg version system update.json
import hashlib,json,os,sys
image,name,version,system,out=sys.argv[1:]
data=open(image,'rb').read();notes=[l.strip() for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'What is new.txt'),encoding='utf8') if l.strip()]
json.dump({'version':version,'file':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest(),'system':system,'notes':notes},open(out,'w',encoding='utf8'),ensure_ascii=False,indent=2)
