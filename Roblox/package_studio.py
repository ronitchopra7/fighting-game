"""Run from any directory to rebuild the Studio place, models and code listing."""
from pathlib import Path
import xml.etree.ElementTree as ET
import itertools,zipfile,re
base=Path(__file__).resolve().parent
order=[
 ("ReplicatedStorage/Combat","CharacterConfigs AssetConfig Scope"),
 ("ServerScriptService/CombatServer","Ragdoll Spatial Moves Engine Dummy Server.server"),
 ("StarterPlayer/StarterPlayerScripts/CombatClient","Camera Effects Pose Hud Client.client")
]
ids=itertools.count(1)
def item(root,kind,name):
    obj=ET.SubElement(root,"Item",{"class":kind,"referent":"RBX"+str(next(ids))})
    props=ET.SubElement(obj,"Properties")
    ET.SubElement(props,"string",name="Name").text=name
    return obj
def xml():
    root=ET.Element("roblox",version="4")
    for name in ("null","nil"):ET.SubElement(root,"External").text=name
    return root
def write(root,name):
    ET.indent(root)
    ET.ElementTree(root).write(base/name,encoding="utf-8",xml_declaration=True)
def vector(props,key,xyz):
    v=ET.SubElement(props,"Vector3",name=key)
    for tag,num in zip("XYZ",xyz):ET.SubElement(v,tag).text=str(num)
def block(world,kind,name,size,y,color):
    props=item(world,kind,name).find("Properties")
    ET.SubElement(props,"bool",name="Anchored").text="true"
    ET.SubElement(props,"Color3uint8",name="Color3uint8").text=str(0xff000000+color)
    if kind=="SpawnLocation":
        ET.SubElement(props,"bool",name="Neutral").text="true"
        ET.SubElement(props,"int",name="Duration").text="0"
    vector(props,"size",size)
    cf=ET.SubElement(props,"CoordinateFrame",name="CFrame")
    for tag,value in zip("X Y Z R00 R01 R02 R10 R11 R12 R20 R21 R22".split(),[0,y,0,1,0,0,0,1,0,0,0,1]):
        ET.SubElement(cf,tag).text=str(value)
place=xml()
world=item(place,"Workspace","Workspace")
block(world,"Part","Training Court",(420,2,420),-1,0x344154)
block(world,"SpawnLocation","SpawnLocation",(9,.4,9),.2,0x4daf9e)
item(place,"TextChatService","TextChatService")
doc=[(base/"README.md").read_text(),"\n# Complete source in installation order\n"]
sources=[]
models=[]
for path,names in order:
    parent=place
    *services,folder=path.split("/")
    for service in services:parent=item(parent,service,service)
    group=item(parent,"Folder",folder)
    for stem in names.split():
        src=(base/path/(stem+".luau")).read_text()
        kind="Script" if stem.endswith(".server") else "LocalScript" if stem.endswith(".client") else "ModuleScript"
        name=stem.split(".")[0]
        props=item(group,kind,name).find("Properties")
        ET.SubElement(props,"ProtectedString",name="Source").text=src
        sources.append(src)
        doc.append(f'\n## {len(sources)}. {path.replace("/",".")}.{name} — {kind}\n\n```luau\n{src}\n```\n')
    model=xml()
    model.append(group)
    filename=services[-1]+".rbxmx"
    models.append(filename)
    write(model,filename)
write(place,"Resonance.rbxlx")
(base/"CompleteSource.md").write_text("".join(doc))
def scripts(name):
    return [n.text for n in ET.parse(base/name).iter("ProtectedString")]
assert sources==scripts("Resonance.rbxlx")==sum([scripts(f) for f in models],[])
assert sources==re.findall(r'```luau\n(.*?)\n```',(base/"CompleteSource.md").read_text(),re.S)
assert len(sources)==14==len(list(base.rglob("*.luau")))
with zipfile.ZipFile(base/"Resonance-Roblox.zip","w",zipfile.ZIP_DEFLATED) as z:
    for path in sorted(base.rglob("*")):
        if path.suffix in {".json",".luau",".md",".rbxlx",".rbxmx",".py"}:
            z.write(path,path.relative_to(base))
print("Verified",len(sources),"scripts across the place, three models and source document.")
