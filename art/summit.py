"""Summit Court environment source. Run python3 art/summit.py to rebuild browser assets."""
import json
import math
import random
from pathlib import Path

ART = Path(__file__).resolve().parents[1] / "public" / "art"
LIMIT = 112
CORE = 72
WEST = (-88,0,20,52,3)
SOUTH = (0,-90,56,20,2)
POOL = dict(x=88, z=0, width=16, depth=112, floor=-.18, level=-.035)
SHRINE = dict(x=0, z=92, width=48, depth=24, height=6)
LIGHT = dict(fog=0xc3dcef, density=.0041, sky=0xceedff, ground=0xe2bb9b,
             sun=0xffe3bb, sunOffset=[-27, 25, 34], fill=0xbbeaff, exposure=1.08,
             horizon=[1.18,.70,.61], zenith=[.042,.195,.61], far=520, petals=5400)
PRACTICE = dict(player=[0,-1], dummy=[0,.75])
SPAWNS = [[0,-11],[0,11],[-11,0],[11,0],[-10,-10],[10,10],[10,-10],[-10,10],[-5,5],[5,-5]]
COLORS = dict(stone2=0x85989f, granite=0xb0bcb9, mat=0xc8bfa8, reed=0xd7ceb8,
              pine=0x387e69, blossom=0xffa6bd, rook=0xe74122, cedar=0x884732,
              moss=0x699a62, grass=0x8db970, cap=0xe5dbc2, basalt=0x506573,
              azalea=0xffd0d8, blush=0xe47999, flag=0xe84d38, crest=0xffca66,
              water=0x39c8cf, basin=0x287684, foam=0xd0ffff, snow=0xeaf6ff,
              ridge=0x778fb9, farPeak=0xaaa8cf, nearPeak=0x38677b)

def layout(original):
    obstacles = [o for o in original["obstacles"] if not o.get("outer")]
    for o in obstacles:
        if o.get("kind")=="gate": o["height"]=7.62
    marks = []
    def add(kind,x,z,w,d,h,**kw):
        obstacles.append(dict(kind=kind,x=x,z=z,width=w,depth=d,height=h,outer=True,**kw))
    def landmark(kind,x,z,w,d):
        marks.append(dict(kind=kind,x=x,z=z,width=w,depth=d))
    def platform(x,z,w,d,h,kind="terrace"):
        add(kind,x,z,w,d,h,walk=True)
        landmark(kind,x,z,w,d)
    def grade(x,z,w,d,h,axis,stairs=False):
        add("stairs" if stairs else "ramp",x,z,w,d,h,grade=axis,walk=True)
        landmark("access",x,z,w,d)

    landmark("court",0,0,62,62)
    landmark("pool",POOL["x"],POOL["z"],POOL["width"],POOL["depth"])
    for z in (-40,0,40):
        platform(POOL["x"],z,POOL["width"]+2,5,.17,"bridge")
    for z in (-20,20):
        for i in range(7):
            add("stone",POOL["x"]+(i-3)*2.35,z+.72*math.sin(i*1.5),1.98,2.25,.09,walk=True)
    x,z,w,d,h=(SHRINE[k] for k in ("x","z","width","depth","height"))
    platform(x,z,w,d,h,"shrine")
    grade(x,z-d/2-12,16,24,h,"z",True)
    for s in (-1,1):
        grade(x+s*(w/2+12),z,24,10,h,"-x" if s==1 else "x")
        add("pillar",x+s*6,z-7,1.2,1.2,h+9,base=h)
        add("wall",x+s*16,z+10,13,1,h+1.15,base=h)
        for k in range(3):
            add("ledge",x+s*15,z-d/2-10+k*4,6,3.8,(k+1)*1.52)
    # West training promenade and southern tea garden.
    platform(*WEST)
    wx,wz,ww,wd,wh=WEST
    grade(wx+ww/2+6,wz,12,14,wh,"-x",True)
    platform(*SOUTH)
    sx,sz,sw,sd,sh=SOUTH
    grade(sx,sz+sd/2+4,18,8,sh,"-z")
    for s in (-1,1):
        grade(wx,wz+s*(wd/2+6),12,12,wh,"-z" if s==1 else "z")
        grade(sx+s*(sw/2+4),sz,8,10,sh,"-x" if s==1 else "x",True)
        add("sakura",sx+s*18,sz-4,1,1,sh+6,base=sh)
        add("sakura",wx-5,wz+s*16,1,1,wh+6,base=wh)
        for side in (-1,1):
            add("lantern",wx+side*7,wz+s*8,.72,.72,wh+2.4,base=wh)
            add("lantern",sx+s*11,sz+side*7,.72,.72,sh+2.4,base=sh)
        for k in (-1,1):
            for xx,zz in [(26,22),(39,43),(66,66),(70,85),(91,75),(100,96),(43,100)]:
                add("sakura",s*xx,k*zz,1,1,6)
            for xx,zz in [(37,16),(16,41),(74,56),(56,78),(93,84)]:
                add("wall",s*xx,k*zz,1 if xx>zz else 12,12 if xx>zz else 1,1.22)
        for zz in (12,22,32,48):
            add("sakura",103,s*zz,1,1,6)
        for xx in (-102,-73):
            add("wall",xx,s*18,1,15,3.7)
        for xx in (-60,60):
            add("wall",xx,s*20,1,19,3.65)
    return dict(limit=LIMIT, floor=0, spawns=SPAWNS, practice=PRACTICE, environment=LIGHT,
                pool=POOL, shrine=SHRINE, landmarks=marks, obstacles=obstacles)

def dress(layout,deck,trim,sky,shape):
    rng=random.Random(820)
    limit=layout["limit"]
    pool=layout["pool"]
    # Outer floor is cut around the basin. Single-sided tiles share material batches.
    deck.box(0,-.76,0,limit*2,.9,limit*2,"basalt")
    for x in range(-limit+4,limit,8):
        for z in range(-limit+4,limit,8):
            if max(abs(x),abs(z))<CORE: continue
            if abs(x-pool["x"])<pool["width"]/2 and abs(z-pool["z"])<pool["depth"]/2: continue
            lane=min(abs(x),abs(z))<8 or abs(x) in (76,100) or abs(z) in (76,100)
            mat=("granite" if (x+z)%16 else "stone2") if lane else rng.choice(["moss","grass","grass"])
            deck.box(x,-.16,z,7.98,.32,7.98,mat)
    for side in (-1,1):
        for radius in (31.5,71.65):
            deck.strip(side*radius,0,.42,2*radius+.42,"cap",.024)
            deck.strip(0,side*radius,2*radius-.42,.42,"cap",.024)
        # A continuous boundary rail replaces the old inner fence.
        for axis in (0,1):
            def edge(a,b,w,d,y,h,mat):
                trim.box(*((a,y,b,w,h,d) if axis else (b,y,a,d,h,w)),mat)
            edge(side*(limit+.16),0,.32,limit*2,.37,.74,"basalt")
            edge(side*(limit+.16),0,.4,limit*2,.8,.12,"cap")
            for i in range(-limit,limit+1,8):
                edge(side*(limit+.16),i,.5,.5,.78,1.56,"cedar")
                edge(side*(limit+.16),i,.53,.53,1.56,.28,"paper")
                edge(side*(limit+.16),i,.68,.68,1.8,.2,"slate")
        for axis in (0,1):
            for k in (-1,1):
                a,b=k*5,side*32
                x,z=(a,b) if axis else (b,a)
                trim.cylinder(x,6.8,z,.49,1.64,"rook")
                trim.cylinder(x,6.45,z,.54,.15,"crest")
                # Suspended paper lanterns sit above the gate passage.
                lx,lz=(k*3.72,b) if axis else (b,k*3.72)
                trim.cylinder(lx,6.72,lz,.035,.72,"hair",6)
                shape(trim,"paper",[(5.32,.23,.23),(5.52,.39,.39),
                      (6.14,.39,.39),(6.34,.23,.23)],lx,lz,12)
                for level in (5.32,6.34):
                    trim.cylinder(lx,level,lz,.27,.12,"slate",12)
                for level in (5.55,6.11):
                    trim.cylinder(lx,level,lz,.399,.055,"rook",12)
                trim.cylinder(lx,5.12,lz,.054,.33,"crest",8)
            for y,width,thick,mat in [(7.26,14,.39,"rook"),(8,17,.48,"slate"),(7.71,16,.12,"crest")]:
                beamDepth=1.18 if mat=="crest" else 1.1
                trim.box(0 if axis else side*32,y,side*32 if axis else 0,
                         width if axis else beamDepth,thick,beamDepth if axis else width,mat)
    x,z=pool["x"],pool["z"]
    deck.box(x,pool["floor"]-.08,z,pool["width"],.16,pool["depth"],"basin")
    deck.box(x,pool["level"]-.01,z,pool["width"],.02,pool["depth"],"water")
    for side in (-1,1):
        deck.box(x+side*(pool["width"]/2+.17),-.09,z,.34,.22,pool["depth"],"cap")
    for o in layout["obstacles"]:
        if not o.get("outer"): continue
        x,z,w,d,h,k=(o[key] for key in ("x","z","width","depth","height","kind"))
        base=o.get("base",0)
        if k=="lantern":
            trim.cylinder(x,base+.67,z,.32,1.34,"basalt",8,.64)
            trim.box(x,base+1.4,z,1,.18,1,"cap",.08)
            trim.box(x,base+1.79,z,.66,.6,.66,"paper")
            trim.box(x,base+2.21,z,1.2,.32,1.2,"slate",.12,.38)
        elif k=="sakura":
            trim.cylinder(x,base+3,z,.5,6,"cedar",9,.63)
            deck.cylinder(x,base+.024,z,2.48,.048,"moss",10)
            for j in range(4):
                a=j*2.4
                deck.cylinder(x+1.9*math.sin(a),base+.018,z+1.9*math.cos(a),1.2,.036,"grass",8)
            for j in range(14):
                a=j*2.4
                radius=1.6+(j%5)*.48
                px,pz=x+math.cos(a)*radius,z+math.sin(a)*radius
                deck.polygon("azalea",[(px-.07,base+.052,pz),(px,base+.052,pz+.045),
                                       (px+.07,base+.052,pz),(px,base+.052,pz-.045)])
            for i in range(7):
                theta=i*2.4
                y=base+7.94-i*.43
                r=2.6 if i else 3.18
                cx=x+math.cos(theta)*i*.54
                cz=z+math.sin(theta)*i*.54
                shape(trim,["azalea","blossom","blossom","azalea","blush","blossom","blush"][i],
                      [(y-1,r*.61,r*.54),(y,r,r*.92),(y+1.27,r*.46,r*.5)],cx,cz,8)
        elif k=="pillar":
            trim.cylinder(x,(base+h)/2,z,.61,h-base,"rook",12,.84)
            for y in (base+.48,h-1.85,h-.3):
                trim.cylinder(x,y,z,.69,.26,"crest")
        elif k=="stairs":
            count=round(h/.2)
            for i in range(count):
                t=(i+.5)/count-.5
                level=h*(i+1)/count
                if o["grade"].startswith("-"): t=-t
                xx,zz,ww,dd=(x+w*t,z,w/count,d) if "x" in o["grade"] else (x,z+d*t,w,d/count)
                deck.box(xx,level/2,zz,ww,level,dd,"stone2" if i%2 else "granite")
        elif k=="ramp":
            pts=[]
            for a,b in [(-1,-1),(-1,1),(1,1),(1,-1)]:
                rise=(a if "x" in o["grade"] else b)*(-1 if "-" in o["grade"] else 1)
                pts.append((x+a*w/2,h*(1+rise)/2,z+b*d/2))
            deck.polygon("granite",pts)
            for side in (-1,1):
                stripe=[]
                for xx,yy,zz in pts:
                    if "x" in o["grade"]: zz=z+side*(d/2-.37)+(zz-z)*.22/d
                    else: xx=x+side*(w/2-.37)+(xx-x)*.22/w
                    stripe.append((xx,yy+.015,zz))
                deck.polygon("crest",stripe)
            for i,q in enumerate(pts):
                r=pts[(i+1)%4]
                deck.polygon("basalt",[q,(q[0],0,q[2]),(r[0],0,r[2]),r])
        elif k=="bridge":
            deck.box(x,(h-.08-.17)/2,z,w-.08,h-.08+.17,d-.08,"cedar")
            for i in range(30):
                deck.box(x+w*((i+.5)/30-.5),h-.04,z,w/30-.02,.08,d,"oak" if i%3 else "cedar")
            for side in (-1,1):
                deck.box(x,h+.005,z+side*(d/2-.12),w,.012,.11,"crest")
        else:
            # The cap owns the walkable face. End the support at its underside.
            bottom,seam=base-.2,h-.11
            deck.box(x,(bottom+seam)/2,z,w,seam-bottom,d,"basalt",.08)
            lip=0 if k in ("terrace","shrine") else .04
            deck.box(x,h-.055,z,w+lip,.11,d+lip,"cap" if k in ("stone","wall","ledge") else "granite",.08)
            if k in ("terrace","shrine"):
                for side in (-1,1):
                    deck.box(x+side*(w/2-.41),h+.01,z,.8,.02,d,"moss")
                    deck.box(x,h+.01,z+side*(d/2-.41),w-1.62,.02,.8,"moss")
                for i in range(1,int(w/4)):
                    deck.box(x-w/2+4*i,h+.005,z,.035,.01,d-1.62,"slate")
                for i in range(1,int(d/4)):
                    deck.box(x,h+.005,z-d/2+4*i,w-1.62,.01,.035,"slate")
    shrine=layout["shrine"]
    x,y,z=shrine["x"],shrine["height"],shrine["z"]-7
    for level,width,thick,mat in [(7,16,.5,"rook"),(8.7,19,.72,"rook"),(9.1,20,.18,"crest"),(9.4,21,.48,"slate")]:
        trim.box(x,y+level,z,width,thick,1.58 if mat=="crest" else 1.5,mat)
    for side in (-1,1):
        trim.box(x+side*8,y+9.85,z,5,.55,1.7,"slate")
        trim.box(x+side*7.5,y+5.4,z,1.32,5.8,.05,"flag")
        trim.cylinder(x+side*6,y+6.2,z-.83,.64,1.1,"paper",10)
    # Stone ring medallions identify the two outer sparring terraces.
    for xx,zz,_,_,level in (WEST,SOUTH):
        for ring,(radius,mat) in enumerate([(6.1,"basalt"),(5.9,"crest"),(5.75,"cap"),(5.4,"stone2")]):
            deck.cylinder(xx,level+.016+ring*.014,zz,radius,.01,mat,48)
        for i in range(8):
            a=math.tau*i/8
            deck.cylinder(xx+4.7*math.sin(a),level+.076,zz+4.7*math.cos(a),.22,.012,"crest",4)
    for ring,(radius,count,material) in enumerate([(limit*1.82,32,"nearPeak"),(limit*2.57,43,"ridge"),(limit*3,48,"farPeak")]):
        for i in range(count):
            a=(i+rng.random()*.41)*math.tau/count
            r=radius+rng.uniform(-12,12)
            x,z=r*math.sin(a),r*math.cos(a)
            h=rng.uniform(19,48)+ring*20
            width=rng.uniform(39,67)
            shape(sky,material,[(-23,width,width*.84),(h*.56,width*.48,width*.42),(h,2,3)],x,z,7)
            if h>62:
                shape(sky,"snow",[(h*.82,width*.207,width*.18),(h+1,2.1,3.1)],x,z,7)

if __name__=="__main__":
    from build_models import arena,data_for
    cfg=layout(json.loads((ART/"arena.json").read_text()))
    models=json.loads((ART/"models.json").read_text())
    models["arena"]=data_for(arena(cfg))
    models["palette"].update({k:[v,0,0] for k,v in COLORS.items()})
    (ART/"arena.json").write_text(json.dumps(cfg,indent=2)+"\n")
    (ART/"models.json").write_text(json.dumps(models,separators=(",",":"))+"\n")
