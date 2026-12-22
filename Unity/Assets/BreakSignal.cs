using System;
using System.Collections.Generic;
using UnityEngine;

public class BreakSignal : MonoBehaviour
{
    [Serializable] class Surface { public int color; public float glow; public float[] vertices; }
    [Serializable] class Part { public string name, parent; public float[] pivot; public Surface[] surfaces; }
    [Serializable] class Cover { public float x,z,width,depth,height; }
    [Serializable] class Yard { public Part[] arena,rook,kite,vesper,raiko,sora,jin; public Cover[] obstacles; public float limit; }

    class Fighter
    {
        public Transform root;
        public CharacterController motor;
        public Dictionary<string,Transform> bones = new();
        public float health, next, swing, vertical, stun;
        public Vector3 impulse;
        public bool guard;
        public float speed;
        public int combo;
        public float comboUntil, gait, landing;
        public bool airborne;
        public float Max => 100;
    }

    Yard yard;
    Camera cam;
    Fighter player, rival;
    Fighter[] roster;
    int selected;
    float yaw, pitch, reset, dashReady;
    bool first;
    string result;
    readonly Dictionary<int,Material> materials = new();

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot() => new GameObject("Break Signal").AddComponent<BreakSignal>();

    void Start()
    {
        gameObject.layer = 8;
        yard = JsonUtility.FromJson<Yard>(Resources.Load<TextAsset>("Yard").text);
        cam = Camera.main;
        if (!cam) cam = new GameObject("Arena camera").AddComponent<Camera>();
        cam.nearClipPlane = .04f;
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(.52f,.39f,.45f);
        RenderSettings.ambientLight = new Color(.48f,.53f,.65f);
        if (!FindAnyObjectByType<Light>()) {
            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(48,35,0);
            sun.shadows = LightShadows.Soft;
        }
        Build(yard.arena,"Summit Court");
        Box(new Vector3(0,-.5f,0),new Vector3(146,1,146));
        foreach (var o in yard.obstacles)
            Box(new Vector3(o.x,o.height/2,o.z),new Vector3(o.width,o.height,o.depth));
        roster = new[] {
            Spawn(yard.rook,"Rook",6.2f), Spawn(yard.kite,"Kite",7.9f),
            Spawn(yard.vesper,"Vesper",7.1f), Spawn(yard.raiko,"Raiko",7.7f),
            Spawn(yard.sora,"Sora",6.8f), Spawn(yard.jin,"Jin",7.3f)
        };
        SelectPair();
        Restart();
    }

    void Box(Vector3 center, Vector3 size)
    {
        var box = gameObject.AddComponent<BoxCollider>();
        box.center = center;
        box.size = size;
    }

    Fighter Build(Part[] parts,string label)
    {
        var f = new Fighter { root = new GameObject(label).transform };
        foreach (var part in parts) {
            var bone = new GameObject(part.name).transform;
            f.bones.Add(part.name,bone);
            bone.SetParent(string.IsNullOrEmpty(part.parent) ? f.root : f.bones[part.parent],false);
            var v = part.pivot;
            bone.localPosition = new Vector3(v[0],v[1],v[2]);
            foreach (var surface in part.surfaces) {
                var obj = new GameObject("Panel");
                obj.transform.SetParent(bone,false);
                var coords = surface.vertices;
                var vertices = new Vector3[coords.Length/3];
                var indices = new int[vertices.Length];
                for (int i=0;i<vertices.Length;i++) {
                    vertices[i] = new Vector3(coords[i*3],coords[i*3+1],coords[i*3+2]);
                    indices[i] = i;
                }
                var mesh = new Mesh { indexFormat=UnityEngine.Rendering.IndexFormat.UInt32, vertices=vertices, triangles=indices };
                mesh.RecalculateNormals();
                obj.AddComponent<MeshFilter>().sharedMesh = mesh;
                int c = surface.color;
                if (!materials.TryGetValue(c,out var mat)) {
                    mat = new Material(Shader.Find("Standard"));
                    mat.color = new Color32((byte)(c>>16),(byte)(c>>8),(byte)c,255);
                    mat.EnableKeyword("_EMISSION");
                    mat.SetColor("_EmissionColor",mat.color*surface.glow);
                    materials[c] = mat;
                }
                obj.AddComponent<MeshRenderer>().sharedMaterial = mat;
            }
        }
        return f;
    }

    void SelectPair()
    {
        player = roster[selected];
        rival = roster[(selected+1)%roster.Length];
        foreach (var fighter in roster) {
            fighter.root.gameObject.SetActive(fighter==player || fighter==rival);
            fighter.bones["torso"].gameObject.SetActive(true);
            fighter.guard=false;
        }
    }

    Fighter Spawn(Part[] parts,string label,float speed)
    {
        var f = Build(parts,label);
        f.speed = speed;
        f.root.localScale = Vector3.one*.9f;
        f.motor = f.root.gameObject.AddComponent<CharacterController>();
        f.motor.radius = .39f;
        f.motor.height = 1.8f;
        f.motor.center = Vector3.up*.9f;
        return f;
    }

    void Place(Fighter f,float z)
    {
        f.motor.enabled = false;
        f.root.position = new Vector3(0,.06f,z);
        f.motor.enabled = true;
        f.health = f.Max;
        f.impulse = Vector3.zero;
        f.stun = f.next = f.vertical = f.swing = f.comboUntil = f.landing = f.gait = 0;
        f.combo = 0;
        f.airborne = false;
    }

    void Restart()
    {
        Place(player,-6);
        Place(rival,6);
        yaw = pitch = reset = dashReady = 0;
        Cursor.lockState = CursorLockMode.Locked;
    }

    void Fight(Fighter f,Fighter enemy,Vector3 direction,bool attack)
    {
        float dt = Time.deltaTime;
        bool ready = Time.time >= f.stun;
        if (f.motor.isGrounded) f.vertical = f==player && ready && Input.GetKeyDown(KeyCode.Space) ? 7.35f : -2;
        f.vertical -= 22*dt;
        Vector3 speed = direction*(ready ? f.speed : 0);
        f.motor.Move((speed + f.impulse + Vector3.up*f.vertical)*dt);
        f.impulse *= Mathf.Exp(-7*dt);
        var pos = f.root.position;
        float edge = yard.limit-.42f;
        f.root.position = new Vector3(Mathf.Clamp(pos.x,-edge,edge),pos.y,Mathf.Clamp(pos.z,-edge,edge));
        var delta = enemy.root.position-pos;
        if (ready && attack && !f.guard && Time.time>=f.next) {
            f.next = Time.time+(f==player ? .36f : .69f);
            f.combo = Time.time < f.comboUntil ? f.combo%4+1 : 1;
            f.comboUntil = Time.time+1.64f;
            f.swing = Time.time+.29f;
            if (delta.magnitude<2.1f && Vector3.Dot(delta.normalized,f.root.forward)>.38f &&
                !Physics.Linecast(pos+Vector3.up,enemy.root.position+Vector3.up,1<<8)) {
                bool blocked = enemy.guard && Vector3.Dot(enemy.root.forward,delta.normalized)<-.3f;
                int damage = f.combo<=2 ? 3 : 4;
                enemy.health = Mathf.Max(0,enemy.health-(blocked ? 1 : damage));
                enemy.impulse = delta.normalized*(blocked ? 2 : 6);
                if (!blocked) enemy.stun = Time.time+.18f;
            }
        }
        float swing = Mathf.Sin(Mathf.Clamp01((f.swing-Time.time)/.29f)*Mathf.PI);
        bool air = !f.motor.isGrounded;
        if (f.airborne && !air) f.landing = Time.time+.24f;
        f.airborne = air;
        float landing = Mathf.Sin(Mathf.PI*Mathf.Clamp01((f.landing-Time.time)/.24f));
        f.gait = Mathf.MoveTowards(f.gait,air ? 0 : speed.magnitude/f.speed,dt*8);
        float step = Mathf.Sin(Time.time*(7+f.speed))*f.gait*35;
        float jump = air ? Mathf.InverseLerp(-4,6,f.vertical) : 0;
        float left = f.combo%2==1 ? swing : 0;
        float right = f.combo%2==0 ? swing : 0;
        void Rotate(string bone,float x,float y=0,float z=0)
        {
            var joint = f.bones[bone];
            joint.localRotation = Quaternion.Slerp(joint.localRotation,Quaternion.Euler(x,y,z),1-Mathf.Exp(-26*dt));
        }
        Rotate("torso",6*f.gait+18*landing+8*jump,24*(left-right),0);
        Rotate("right_arm",f.guard ? -95 : -28+step-85*right,0,10);
        Rotate("left_arm",f.guard ? -95 : -28-step-85*left,0,-10);
        Rotate("right_hand",-64*(1-right));
        Rotate("left_hand",-64*(1-left));
        Rotate("left_leg",step-54*jump-25*landing);
        Rotate("right_leg",-step+(air ? 35*jump-20 : 0)-25*landing);
        Rotate("left_boot",Mathf.Max(0,step)+44*landing+(air ? 32 : 0));
        Rotate("right_boot",Mathf.Max(0,-step)+44*landing+(air ? 26 : 0));
    }

    void Update()
    {
        if (reset>0) {
            if (Time.time>=reset) Restart();
            return;
        }
        if (Input.GetKeyDown(KeyCode.Escape)) Cursor.lockState = CursorLockMode.None;
        if (Input.GetMouseButtonDown(0)) Cursor.lockState = CursorLockMode.Locked;
        if (Input.GetKeyDown(KeyCode.V)) first = !first;
        if (Input.GetKeyDown(KeyCode.Tab)) {
            selected=(selected+1)%roster.Length;
            SelectPair();
            rival.guard = false;
            rival.bones["torso"].gameObject.SetActive(true);
            Restart();
        }
        yaw += Input.GetAxisRaw("Mouse X")*2;
        pitch = Mathf.Clamp(pitch-Input.GetAxisRaw("Mouse Y")*2,-40,45);
        player.root.rotation = Quaternion.Euler(0,yaw,0);
        Vector3 move = player.root.TransformDirection(new Vector3(Input.GetAxisRaw("Horizontal"),0,Input.GetAxisRaw("Vertical")).normalized);
        player.guard = Input.GetKey(KeyCode.F);
        if (Time.time>=dashReady && Input.GetKeyDown(KeyCode.Q)) {
            player.impulse = (move==Vector3.zero ? player.root.forward : move)*18;
            dashReady = Time.time+1.35f;
        }
        Fight(player,rival,move,Input.GetMouseButton(0));
        Vector3 toward = Vector3.ProjectOnPlane(player.root.position-rival.root.position,Vector3.up);
        if (toward.sqrMagnitude>.001f) rival.root.forward = toward.normalized;
        if (rival.health>0) Fight(rival,player,toward.magnitude>1.5f ? toward.normalized : Vector3.zero,toward.magnitude<1.95f);
        player.bones["torso"].gameObject.SetActive(!first);
        var aim = Quaternion.Euler(pitch,yaw,0);
        var eye = player.root.position+Vector3.up*1.431f;
        var target = first ? eye : eye-aim*Vector3.forward*4+Vector3.up;
        if (!first && Physics.Linecast(eye,target,out var hit,1<<8)) target = hit.point+hit.normal*.15f;
        cam.transform.SetPositionAndRotation(target,first ? aim : Quaternion.LookRotation(eye+aim*Vector3.forward*3-target));
        if (player.health*rival.health==0) {
            result = player.health>0 ? "Victory" : "Knockout";
            reset = Time.time+2;
        }
    }

    void OnGUI()
    {
        GUI.Box(new Rect(12,12,450,52),player.root.name+"   "+player.health+" HP      /      "+rival.root.name+"   "+rival.health+" HP\nWASD   Mouse 1 strike   F guard   Q dash   Space jump   V view   Tab cycle");
        GUI.Label(new Rect(Screen.width/2-6,Screen.height/2-10,120,25),reset>0 ? result : "+");
    }
}
