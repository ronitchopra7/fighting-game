"""Build the shared low-poly meshes. Run with Python, or with Blender to save a .blend."""
import json
import math
from pathlib import Path
import random
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "public" / "art"
PALETTE = {
    "graphite": [0x242a39, 0, 0.16], "rubber": [0x131c29, 0, 0.1],
    "rook": [0xcf5928, 0, 0.2], "rook_gold": [0xffa341, 0, 0.16],
    "heat": [0xffc054, 0.9, 0.12], "kite": [0x27a7b3, 0, 0.22],
    "ceramic": [0xcdddda, 0, 0.12], "ion": [0x59f5d9, 0.8, 0.12],
    "stone": [0x344650, 0, 0], "stone2": [0x40515e, 0, 0],
    "stone3": [0x384b59, 0, 0], "edge": [0x202d43, 0, 0.1],
    "steel": [0x4c6573, 0, 0.25], "line": [0x91a3a0, 0.16, 0],
    "floor_blue": [0x236d74, 0.10, 0.05], "floor_gold": [0x985b3e, 0.13, 0.05],
    "far": [0x4b5466, 0, 0], "far_dark": [0x30384e, 0, 0],
    "sand": [0x655962, 0, 0], "red": [0xfa623c, 0.7, 0],
}


class Part:
    def __init__(self, name, pivot=(0, 0, 0), parent=""):
        self.name, self.pivot, self.parent = name, pivot, parent
        self.surfaces = {}

    def polygon(self, material, points):
        vertices = self.surfaces.setdefault(material, [])
        for index in range(1, len(points) - 1):
            for point in (points[0], points[index], points[index + 1]):
                vertices.extend(round(value, 4) for value in point)

    def rings(self, bottom, top, material, cap=None):
        self.polygon(material, bottom)
        self.polygon(cap or material, list(reversed(top)))
        for i in range(len(bottom)):
            j = (i + 1) % len(bottom)
            self.polygon(material, [bottom[i], top[i], top[j], bottom[j]])

    def box(self, x, y, z, width, height, depth, material, bevel=0, taper=1):
        def ring(level, scale):
            w, d = width * scale / 2, depth * scale / 2
            b = min(bevel, w * .8, d * .8)
            corners = [(-w+b,-d),(w-b,-d),(w,-d+b),(w,d-b),(w-b,d),
                       (-w+b,d),(-w,d-b),(-w,-d+b)] if b else [(-w,-d),(w,-d),(w,d),(-w,d)]
            return [(x+a, level, z+c) for a, c in corners]
        self.rings(ring(y-height/2, 1), ring(y+height/2, taper), material)

    def cylinder(self, x, y, z, radius, height, material, sides=12, taper=1):
        def ring(level, scale):
            return [(x+math.cos(i*math.tau/sides)*radius*scale, level,
                     z+math.sin(i*math.tau/sides)*radius*scale) for i in range(sides)]
        self.rings(ring(y-height/2, 1), ring(y+height/2, taper), material)

    def strip(self, x, z, width, depth, material, height=.011):
        self.box(x, height/2, z, width, height, depth, material)


PALETTE.update({
    "cedar":[0x743c2b,0,0], "oak":[0xb5794e,0,0], "mat":[0xb5a67d,0,0],
    "reed":[0xc7b78e,0,0], "paper":[0xffda98,.32,0], "blond":[0xffc04d,0,0],
    "umber":[0x995939,0,0], "honey":[0xd99366,0,0], "hair":[0x24181c,0,0],
    "lips":[0x713932,0,0], "linen":[0xf3dec0,0,0], "denim":[0x24334b,0,0],
})


def shape(part, material, levels, x=0, z=0, sides=12):
    """Loft elliptical cross sections around a joint in local coordinates."""
    previous = None
    for y, width, depth in levels:
        ring = [(x+width*math.cos(i*math.tau/sides), y,
                 z+depth*math.sin(i*math.tau/sides)) for i in range(sides)]
        if previous is None:
            part.polygon(material, ring)
        else:
            for i in range(sides):
                j = (i+1)%sides
                part.polygon(material,[previous[i],ring[i],ring[j],previous[j]])
        previous = ring
    part.polygon(material,list(reversed(previous)))


styles = {
    "rook": (0xcf5928,0xffa54f,.316,"umber","hair"),
    "kite": (0x128d98,0x61f3d6,.219,"honey","blond"),
    "vesper": (0x392452,0xc390ff,.228,"umber","hair"),
    "raiko": (0x9d2825,0xffdf53,.264,"honey","red"),
    "sora": (0x285785,0x83d6ff,.21,"honey","linen"),
    "jin": (0x174840,0xaff564,.242,"umber","hair")
}
for name,(base,accent,*_) in styles.items():
    PALETTE[name+"_coat"]=[base,0,0]
    PALETTE[name+"_trim"]=[accent,.28,0]
PALETTE.update({"blossom":[0xe59eaa,0,0],"pine":[0x346055,0,0],
                "slate":[0x304454,0,0],"granite":[0x798486,0,0]})


def fighter(name):
    heavy = name=="rook"
    _,_,width,skin,hair=styles[name]
    cloth,trim=name+"_coat", name+"_trim"
    torso = Part("torso",(0,.96,0))
    shape(torso,"denim",[(-.10,.18,.13),(.015,.21,.14),(.10,.17,.12)])
    shape(torso,cloth,[(.06,.18,.13),(.16,.166,.115),(.39,width,.157),
                        (.49,width,.12),(.55,.105,.095)])
    shape(torso,trim,[(.065,.185,.14),(.106,.183,.135)])
    shape(torso,skin,[(.515,.089,.08),(.63,.071,.074)])
    head = Part("head",(0,.575,.012),"torso")
    shape(head,skin,[(.01,.049,.067),(.048,.091,.103),(.136,.113,.118),
                     (.223,.107,.11),(.268,.068,.07)],z=.012)
    shape(head,hair,[(.177,.116,.119),(.239,.121,.13),(.293,.083,.094),
                       (.31,.045,.05)],z=-.012)
    if heavy:
        shape(head,"hair",[(.002,.052,.067),(.032,.083,.10),(.064,.098,.108)],z=.014)
    elif name=="vesper":
        shape(head,cloth,[(.002,.066,.091),(.094,.114,.135)],z=.012)
        shape(head,hair,[(.02,.043,.045),(.22,.083,.065)],z=-.115)
        shape(torso,trim,[(.49,.147,.142),(.56,.133,.128)])
    elif name=="sora":
        shape(head,hair,[(.22,.049,.058),(.31,.078,.079),(.36,.034,.041)],z=-.103)
        shape(torso,cloth,[(-.19,.268,.185),(.096,.181,.129)])
        shape(head,trim,[(.162,.12,.124),(.19,.121,.128)],z=.011)
    elif name=="jin":
        for i in range(9):
            angle=i*math.tau/9
            shape(head,hair,[(.17,.04,.04),(.266,.082,.08),(.34,.036,.04)],.082*math.cos(angle),.08*math.sin(angle),7)
        shape(head,trim,[(.157,.13,.134),(.195,.142,.139)])
        torso.box(-.15,-.065,0,.06,.32,.16,trim)
    elif name=="raiko":
        for i in range(5):
            shape(head,hair,[(.21,.058,.04),(.39-i*.017,.014,.012)],0,.086-i*.043,6)
        shape(torso,trim,[(.49,.157,.132),(.592,.139,.13)])
    else:
        for i in range(12):
            angle = i*math.tau/12
            x,z = .085*math.cos(angle),.09*math.sin(angle)
            base = [(x+.046*math.cos(j*math.pi/3),.219,z+.049*math.sin(j*math.pi/3)) for j in range(6)]
            tip = (x*1.6,.32+.041*(i%3),z*1.3-.042)
            for j in range(6):
                head.polygon("blond",[base[j],tip,base[(j+1)%6]])
    shape(torso,"hair",[(.067,.194,.146),(.12,.19,.145)])
    torso.box(0,.085,.153,.075,.072,.046,"hair")
    for sign in (-1,1):
        for i in range(9):
            torso.box(sign*(.108-i*.012),.515-i*.036,.121+i*.004,.057,.058,.032,trim)
    if heavy:
        for sign in (-1,1):
            shape(torso,cloth,[(.292,.074,.053),(.39,.146,.09),(.47,.112,.066)],sign*.128,.079)
    shape(head,skin,[(.085,.021,.024),(.10,.018,.033),(.15,.009,.01)],z=.119)
    head.box(0,.069,.126,.063,.009,.009,"lips")
    parts = [torso,head]
    for sign, side in ((-1,"left"),(1,"right")):
        x = sign*.047
        head.box(x,.131,.122,.042,.014,.009,"linen")
        head.box(x,.131,.128,.018,.017,.006,"hair")
        head.box(x,.154,.121,.059,.012,.009,"hair")
        shape(head,skin,[(.083,.01,.016),(.118,.022,.024),(.15,.012,.017)],sign*.11)
        arm = Part(side+"_arm",(sign*width,.445,0),"torso")
        if heavy:
            shape(arm,skin,[(-.296,.067,.07),(-.207,.103,.109),(-.12,.081,.081)])
        shape(arm,skin,[(-.32,.055,.054),(-.19,.077,.079),(-.09,.069,.068),(.01,.069,.07)])
        shape(arm,cloth,[(-.14,.087,.088),(.005,.097,.10),(.064,.059,.064)],sides=10)
        shape(arm,trim,[(-.148,.088,.089),(-.121,.092,.092)])
        hand = Part(side+"_hand",(0,-.30,0),arm.name)
        shape(hand,skin,[(-.235,.043,.046),(-.094,.068,.063),(-.01,.056,.059),(.035,.034,.033)])
        shape(hand,trim,[(-.264,.056,.06),(-.177,.058,.059)])
        shape(hand,"hair",[(-.367,.041,.05),(-.344,.071,.08),(-.28,.072,.076),(-.245,.05,.055)],z=.017)
        shape(hand,skin,[(-.326,.022,.026),(-.279,.027,.034)],-sign*.057,.054)
        leg = Part(side+"_leg",(sign*.114,0,0),"torso")
        shape(leg,"denim",[(-.464,.076,.082),(-.31,.088,.10),(-.112,.119,.126),(.015,.104,.119)])
        shin = Part(side+"_boot",(0,-.446,0),leg.name)
        shape(shin,"denim",[(-.394,.059,.066),(-.20,.091,.093),(-.10,.092,.091),(.036,.071,.078)])
        shape(shin,cloth,[(-.486,.082,.147),(-.431,.08,.139),(-.36,.063,.071)],z=.049)
        shape(shin,"linen",[(-.514,.083,.151),(-.482,.085,.151)],z=.049)
        parts.extend([arm,hand,leg,shin])
    return parts


import summit
PALETTE.update({k:[v,0,0] for k,v in summit.COLORS.items()})

def arena(layout):
    deck, trim, skyline = Part("deck"), Part("architecture"), Part("skyline")
    deck.box(0,-.22,0,64,.4,64,"cedar")
    for i in range(31):
        for j in range(16):
            deck.box((i-15)*2,-.04,(j-7.5)*4,1.977,.08,3.975,
                     "reed" if (i+j)%2 else "mat")
    deck.box(0,-.43,0,146,.56,146,"slate")
    for x in range(-68,69,8):
        for z in range(-68,69,8):
            if abs(x)<32 and abs(z)<32:
                continue
            deck.box(x,-.13,z,7.974,.26,7.974,"granite" if abs(x)==4 or abs(z)==4 else "stone2")
    for sign in (-1,1):
        for distance in (7,29,71):
            deck.strip(sign*distance,0,.11,2*distance,"cedar")
            deck.strip(0,sign*distance,2*distance-.13,.11,"cedar")
        for lane in (-46,46):
            deck.cylinder(lane,.012,sign*24,7,.024,"rook_gold",40)
            deck.cylinder(lane,.029,sign*24,6.78,.01,"mat",40)
    for o in layout["obstacles"]:
        if o.get("outer"): continue
        x,z=o["x"],o["z"]
        kind=o.get("kind")
        if kind=="tree":
            trim.cylinder(x,3,z,.7,6,"hair",8,.63)
            leaves="blossom" if x*z>0 else "pine"
            for dx,dz,y in [(0,0,8),(-2,1,6),(2,-1,6.7),(1,2,5.6)]:
                shape(trim,leaves,[(y-1,1,1),(y,3.15,2.8),(y+1.9,1.6,1.8)],x+dx,z+dz,8)
        elif kind=="gate":
            trim.cylinder(x,3.5,z,.5,7,"rook")
            trim.cylinder(x,.42,z,.62,.84,"hair")
            trim.cylinder(x,5.56,z,.53,.22,"heat")
        elif kind=="temple":
            for level in range(3):
                y=level*4
                width=12-level*2
                trim.box(x,y+1.5,z,width,3,width-2,"cedar")
                trim.box(x,y+2,z,width+.04,.87,width-1.96,"paper")
                trim.box(x,y+3.52,z,width+3,1.1,width+1,"slate",.4,.72)
                for side in (-1,1):
                    for t in range(-3,4):
                        trim.box(x+t, y+2,z+side*(width-2)/2,.16,1,.18,"hair")
            trim.cylinder(x,13,z,.35,2.4,"rook_gold",8,.1)
        else:
            trim.cylinder(x,.16,z,.6,.32,"hair")
            trim.cylinder(x,1.39,z,.23,2.28,"cedar")
            trim.cylinder(x,1.85,z,.48,1.88,"rook" if x<0 else "kite")
            for level in (1,1.76,1.92,2.7):
                trim.cylinder(x,level,z,.49,.074,"linen")
    summit.dress(layout,deck,trim,skyline,shape)
    return [deck,trim,skyline]


def data_for(parts):
    return [{"name": part.name, "pivot": part.pivot, "parent": part.parent,
             "surfaces": part.surfaces} for part in parts]


def save_blender(models):
    import bpy

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    materials = {}
    for name, (number, glow, metal) in PALETTE.items():
        rgb = [(number >> shift & 255)/255 for shift in (16,8,0)]
        linear = [(c/12.92 if c < .04045 else ((c+.055)/1.055)**2.4) for c in rgb]
        material = bpy.data.materials.new(name)
        material.diffuse_color = (*linear, 1)
        material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*linear, 1)
        shader.inputs["Metallic"].default_value = metal
        shader.inputs["Emission Color"].default_value = (*linear, 1)
        shader.inputs["Emission Strength"].default_value = glow
        materials[name] = material

    for name, parts in models.items():
        collection = bpy.data.collections.new(name.capitalize())
        bpy.context.scene.collection.children.link(collection)
        if name != "arena":
            collection.hide_viewport = True
            collection.hide_render = True
        objects = {}
        for part in parts:
            points, faces, indices = [], [], []
            point_indices = {}
            mesh = bpy.data.meshes.new(name + "_" + part.name)
            for material, coordinates in part.surfaces.items():
                mesh.materials.append(materials[material])
                for index in range(0,len(coordinates),9):
                    face = []
                    for vertex in range(index,index+9,3):
                        x,y,z = coordinates[vertex:vertex+3]
                        point = (x,z,y)
                        point_index = point_indices.setdefault(point, len(points))
                        if point_index == len(points):
                            points.append(point)
                        face.append(point_index)
                    faces.append((face[0],face[2],face[1]))
                    indices.append(len(mesh.materials)-1)
            mesh.from_pydata(points, [], faces)
            for face, index in zip(mesh.polygons, indices):
                face.material_index = index
            mesh.update()
            obj = bpy.data.objects.new(part.name, mesh)
            collection.objects.link(obj)
            if part.parent:
                obj.parent = objects[part.parent]
            x,y,z = part.pivot
            obj.location = (x,z,y)
            objects[part.name] = obj

    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "art" / "RelayYard.blend"))


def save_glb(models):
    """Write an importable glTF with separate mesh nodes and shared materials."""
    binary = bytearray()
    gltf = {"asset": {"version": "2.0", "generator": "Break Signal"},
            "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
            "materials": [], "bufferViews": [], "accessors": [], "buffers": []}
    material_ids = {}
    for name, (number, glow, metal) in PALETTE.items():
        rgb = [(number >> shift & 255) / 255 for shift in (16, 8, 0)]
        linear = [c / 12.92 if c < .04045 else ((c+.055)/1.055)**2.4 for c in rgb]
        material_ids[name] = len(gltf["materials"])
        gltf["materials"].append({"name": name,
            "pbrMetallicRoughness": {"baseColorFactor": [*linear,1],
                                     "metallicFactor": metal, "roughnessFactor": .82},
            "emissiveFactor": [component*glow for component in linear]})

    for name, parts in models.items():
        root = len(gltf["nodes"])
        gltf["scenes"][0]["nodes"].append(root)
        gltf["nodes"].append({"name": "Summit Court" if name=="arena" else name.title(),
                              "translation": [0,0,0] if name=="arena" else [(list(styles).index(name)-2.5)*1.8,0,0],
                              "children": []})
        ids = {"": root}
        for part in parts:
            node = len(gltf["nodes"])
            gltf["nodes"][ids[part.parent]].setdefault("children", []).append(node)
            ids[part.name] = node
            gltf["nodes"].append({"name": part.name, "translation": part.pivot, "mesh": len(gltf["meshes"])})
            mesh = {"name": part.name, "primitives": []}
            gltf["meshes"].append(mesh)
            for material, coordinates in part.surfaces.items():
                offset = len(binary)
                binary.extend(struct.pack(f"<{len(coordinates)}f", *coordinates))
                view = len(gltf["bufferViews"])
                gltf["bufferViews"].append({"buffer":0,"byteOffset":offset,
                                            "byteLength":len(binary)-offset,"target":34962})
                index = len(gltf["accessors"])
                gltf["accessors"].append({"bufferView":view, "componentType":5126,
                    "count":len(coordinates)//3, "type":"VEC3",
                    "min":[min(coordinates[axis::3]) for axis in range(3)],
                    "max":[max(coordinates[axis::3]) for axis in range(3)]})
                mesh["primitives"].append({"attributes":{"POSITION":index}, "material":material_ids[material]})

    gltf["buffers"].append({"byteLength":len(binary)})
    header = json.dumps(gltf, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    glb = struct.pack("<4sII", b"glTF", 2, 28+len(header)+len(binary))
    glb += struct.pack("<I4s",len(header),b"JSON")+header
    glb += struct.pack("<I4s",len(binary),b"BIN\0")+binary
    (ROOT / "art" / "RelayYard.glb").write_bytes(glb)


def main():
    layout = json.loads((ART / "arena.json").read_text())
    models = {"arena":arena(layout), **{key:fighter(key) for key in styles}}
    if "--blend-only" not in sys.argv:
        (ART / "models.json").write_text(json.dumps({
            "palette": PALETTE, **{name: data_for(parts) for name, parts in models.items()}
        }, separators=(",", ":")) + "\n")
    if "--glb" in sys.argv:
        save_glb(models)
    if "--blend" in sys.argv or "--blend-only" in sys.argv:
        save_blender(models)


if __name__ == "__main__":
    main()
