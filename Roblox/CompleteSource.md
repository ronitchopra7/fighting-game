# Resonance • Roblox Battlegrounds

## Open in Studio

Open **Resonance.rbxlx** from Roblox Studio using File → Open from File. Use Play (F5), not Run, to create a local player. A flat training platform, spawn and mint-colored training dummy are included. The dummy is invincible, displays its full HP bar and returns after displacement. Add a part named `DummySpawn` to Workspace to move its starting spot.

For an existing experience, insert the three models once in Edit mode. Put the **Combat** folder from ReplicatedStorage.rbxmx inside ReplicatedStorage. Put **CombatServer** from ServerScriptService.rbxmx inside ServerScriptService. Put **CombatClient** from StarterPlayerScripts.rbxmx inside StarterPlayer → StarterPlayerScripts. Remove previous copies first to prevent duplicate controllers. Use a normal Roblox humanoid avatar with HumanoidRootPart and Motor6D joints. Keep TextChatService chat enabled.

The source folders also map through default.project.json for Rojo. The server creates CombatInput and CombatVFXEvent automatically. No plugins, packages or uploaded animations are necessary. All 14 scripts appear below in dependency order in CompleteSource.md.

## Controls

- Hold or click mouse button 1 for a four-hit string. Hold F to block. Tap F within 150 ms of a blockable hit to parry. Guard breakers bypass parries. A new parry window requires 450 ms between guard starts.
- Press Q with movement input to dash. Q during stun or ragdoll uses the independent 20-second escape cooldown and grants 300 ms of immunity.
- Use 1–4 for skills and G at 100 meter. Damage dealt earns one meter point per HP. Damage taken earns 0.65 per HP.
- In chat use `/char Brawler`, `/char Blade`, `/char Vanguard` or `/char Arcanist`. Switching requires idle state and a two-second switch interval. Finish active buffs and snares first. The switch preserves health percentage and slot cooldowns and resets meter.
- Set DEBUG_HITBOXES to false in Spatial to hide Studio query boxes. Red boxes show the broad spatial query. Radius, cone, obstruction, immunity and hit deduplication checks can narrow the final targets.

## Implementation notes

The client predicts local poses and keeps one buffered input for 240 ms. The server checks the sender, current character, sequence, rate, state, cooldowns and meter. It chooses the moves, targets and damage. Acknowledgments correct rejected predictions. Server time drives active windows and HUD cooldowns. Nearby clients within 180 studs receive presentation events. A guard break and ragdoll can overlap. The longer incapacitation determines recovery.

The Arcanist snare lands up to 15 studs ahead and ticks five times. Vanguard's activation stomp pushes without dealing damage. Colossus resists ordinary M1 flinches but the fourth-hit finisher still knocks down. Crimson Tempo uses a 60-degree half-angle and 80 ms of local visual hitstop. The server simulation keeps running. The arc, streak, rune, sphere, impact and ring visuals are procedural. Placeholder animation and sound IDs live in AssetConfig. Procedural poses work with the zero IDs. The built-in parry ping is the only default audio. Replace zero sound IDs with authorized uploads for additional sounds. Tune move timings alongside replacement clips.

## Studio acceptance checks

1. Play on a baseplate. Check the dummy, Brawler's 100 HP, four slots and idle state. Hold M1. Confirm four 4-point hits, knockdown, recovery and a new string after a one-second pause. Check directions with W/A/S/D and Q.
2. Start a server with two clients. Block an incoming Brawler jab for 0.8 damage and no push. Time a fresh block for zero damage and attacker stun. Block Meteor Dash for 18 damage and a 1.5-second guard break. Escape during stun and again during ragdoll after the 20-second cooldown.
3. Test Rising Uppercut, Ground Slam and five Flurry Barrage hits. Charge Titan Surge on the dummy. Verify 25 HP of healing capped at max, speed 22 and 5 damage per jab for 15 seconds.
4. Switch to Blade. Verify 95 max HP, Crescent Wave stopping at walls, Phantom Step behind the nearest opponent, piercing movement, two 9-point spin hits and the 35-point cone ultimate.
5. Switch to Vanguard. Verify the 0.4-second hold and throw, Earthshatter line, charge carry and melee counter. Test escaping from the carry. Check enlarged boxes and armor during Colossus.
6. Switch to Arcanist. Verify the orb explosion, five 2-point rune ticks, radial repel, half-second beam charge and 0.8-second Supernova warning. Stand behind a solid wall to test line of sight.
7. Reset characters during a grab, buff and ragdoll. Repeat with R6 and R15. Check Studio Output for errors and inspect for leftover constraints, highlights, connections or duplicate HUDs. Confirm subsequent inputs still work and target joints recover.

# Complete source in installation order

## 1. ReplicatedStorage.Combat.CharacterConfigs — ModuleScript

```luau
--!strict
export type Move = {
    name:string, cooldown:number, damage:number, blockBreak:boolean,
    startup:number, active:number, endLag:number, kind:string,
    range:number, width:number, push:number, lift:number, ragdoll:number, stun:number
}
export type Kit = {
    maxHealth:number, walkSpeed:number, m1Damage:number, color:Color3,
    moves:{Move}, ultimate:Move
}
local function move(name:string, cd:number, damage:number, breaker:boolean,
    startup:number, active:number, recovery:number, kind:string,
    range:number, width:number, push:number, lift:number, fall:number, stun:number):Move
    return {name=name,cooldown=cd,damage=damage,blockBreak=breaker,
        startup=startup,active=active,endLag=recovery,kind=kind,
        range=range,width=width,push=push,lift=lift,ragdoll=fall,stun=stun}
end
local kits:{[string]:Kit} = {
    Brawler={
        maxHealth=100,walkSpeed=17,m1Damage=4,color=Color3.fromRGB(255,135,62),
        moves={
            move("Meteor Dash",8,18,true,.12,.24,.32,"meteor",6,6,75,14,1.2,.4),
            move("Rising Uppercut",10,14,false,.14,.08,.08,"upper",7,6,4,55,.8,.4),
            move("Ground Slam",12,20,true,.27,.12,.42,"slam",14,0,24,44,.7,.4),
            move("Flurry Barrage",14,4,false,.11,.58,.14,"flurry",8,6,28,9,.65,.28)
        },
        ultimate=move("Titan Surge",0,0,false,0,.28,.18,"titan",0,0,0,0,0,0)
    },
    Blade={
        maxHealth=95,walkSpeed=19,m1Damage=3.5,color=Color3.fromRGB(255,63,105),
        moves={
            move("Crescent Wave",7,12,false,.14,.5,.18,"wave",50,7,9,0,0,.38),
            move("Phantom Step",9,12,false,.09,.1,.12,"blink",35,6,4,0,0,.52),
            move("Severing Lunge",11,16,true,.16,.27,.32,"pierce",8,5,60,12,1,.35),
            move("Tempest Spin",13,9,false,.14,.38,.13,"spin",12,0,28,7,.75,.54)
        },
        ultimate=move("Crimson Tempo",0,35,false,.05,.08,.38,"tempo",25,0,70,15,1,.6)
    },
    Vanguard={
        maxHealth=125,walkSpeed=14,m1Damage=5,color=Color3.fromRGB(255,205,91),
        moves={
            move("Iron Grip",10,18,true,.17,.4,.2,"grab",7,6,44,18,1.5,.45),
            move("Earthshatter",12,20,true,.28,.09,.09,"quake",28,9,5,48,.9,.5),
            move("Unstoppable Charge",13,16,false,.16,.62,.18,"charge",7,7,39,16,1,.45),
            move("Tectonic Counter",15,22,false,0,1.2,.34,"counter",8,0,12,-65,1.4,.55)
        },
        ultimate=move("Colossus Stance",0,0,false,0,.22,.3,"colossus",12,0,36,16,0,.28)
    },
    Arcanist={
        maxHealth=90,walkSpeed=16,m1Damage=3,color=Color3.fromRGB(117,138,255),
        moves={
            move("Arcane Bolt",5,12,false,.16,.52,.1,"bolt",65,2,4,0,0,.72),
            move("Gravity Snare",11,2,false,.2,.1,.22,"snare",12,0,0,0,0,.51),
            move("Pulse Repel",9,10,false,0,.12,.25,"repel",11,0,88,20,.9,.4),
            move("Astral Beam",14,22,true,.5,.12,.38,"beam",75,5,38,8,0,.5)
        },
        ultimate=move("Supernova Domain",0,38,true,.8,.15,.5,"nova",30,0,76,55,1.2,.6)
    }
}
return kits

```

## 2. ReplicatedStorage.Combat.AssetConfig — ModuleScript

```luau
--!strict
-- Replace any zero with an animation or audio asset authorized for this experience.
-- Keys are move names or universal actions. Keep animations aligned with startup.
local empty="rbxassetid://0"
local animations:{[string]:string}={}
local sounds:{[string]:string}={}
local function add(key:string)
    animations[key]=empty
    sounds[key]=empty
end
for _,key in ipairs({"M1_1","M1_2","M1_3","M1_4","Dash","Evasive","Block",
    "Hit","Guard","Parry","GuardBreak","Awaken","Throw","Detonate"}) do
    add(key)
end
for _,kit in pairs(require(script.Parent.CharacterConfigs)) do
    for _,m in ipairs(kit.moves) do add(m.name) end
    add(kit.ultimate.name)
end
return {Empty=empty,Animations=animations,Sounds=sounds,
    -- Built-in Roblox sound, no uploaded ID needed.
    ParryFallback="rbxasset://sounds/electronicpingshort.wav"}

```

## 3. ReplicatedStorage.Combat.Scope — ModuleScript

```luau
--!strict
type Item = Instance | RBXScriptConnection | (() -> ())
local Scope={}
function Scope.new()
    local items:{Item}={}
    local closed=false
    local function dispose(x:Item)
        if typeof(x)=="RBXScriptConnection" then x:Disconnect()
        elseif typeof(x)=="Instance" then x:Destroy()
        else x() end
    end
    local function add(x:Item)
        if closed then dispose(x) else table.insert(items,x) end
    end
    local function clear()
        if closed then return end
        closed=true
        for i=#items,1,-1 do
            local ok,err=pcall(dispose,items[i])
            if not ok then warn(err) end
        end
        table.clear(items)
    end
    return {add=add,clear=clear}
end
return Scope

```

## 4. ServerScriptService.CombatServer.Ragdoll — ModuleScript

```luau
local Scope=require(game.ReplicatedStorage.Combat.Scope)
local Ragdoll={}
-- Ownership is managed by the server simulation throughout forced motion.
function Ragdoll.start(model,hum)
    local scope=Scope.new()
    local neck,stand,rotate=hum.RequiresNeck,hum.PlatformStand,hum.AutoRotate
    hum.RequiresNeck=false
    hum.PlatformStand=true
    hum.AutoRotate=false
    hum:ChangeState(Enum.HumanoidStateType.Physics)
    scope.add(function()
        if hum.Parent then
            hum.RequiresNeck=neck
            hum.PlatformStand=stand
            hum.AutoRotate=rotate
            if hum.Health>0 then hum:ChangeState(Enum.HumanoidStateType.GettingUp) end
        end
    end)
    for _,j in ipairs(model:GetDescendants()) do
        if j:IsA("Motor6D") and j.Enabled and j.Part0 and j.Part1
            and j.Part0.Name~="HumanoidRootPart" and j.Part1.Name~="HumanoidRootPart"
            and j.Part1.Parent==model then
            local a,b=Instance.new("Attachment"),Instance.new("Attachment")
            a.CFrame=j.C0
            b.CFrame=j.C1
            a.Parent=j.Part0
            b.Parent=j.Part1
            scope.add(a)
            scope.add(b)
            local socket=Instance.new("BallSocketConstraint")
            socket.Attachment0=a
            socket.Attachment1=b
            socket.LimitsEnabled=true
            socket.UpperAngle=j.Name=="Neck" and 35 or 65
            socket.TwistLimitsEnabled=true
            socket.TwistLowerAngle=-40
            socket.TwistUpperAngle=40
            socket.Parent=j.Part0
            scope.add(socket)
            local pair=Instance.new("NoCollisionConstraint")
            pair.Part0=j.Part0
            pair.Part1=j.Part1
            pair.Parent=j.Part0
            scope.add(pair)
            local limb=j.Part1
            local solid=limb.CanCollide
            limb.CanCollide=true
            j.Enabled=false
            scope.add(function()
                if j.Parent then j.Enabled=true end
                if limb.Parent then limb.CanCollide=solid end
            end)
        end
    end
    return scope.clear
end
return Ragdoll

```

## 5. ServerScriptService.CombatServer.Spatial — ModuleScript

```luau
local Run=game:GetService("RunService")
local Scope=require(game.ReplicatedStorage.Combat.Scope)
local Spatial={DEBUG_HITBOXES=true}
local function debugBox(cf,size)
    if not Spatial.DEBUG_HITBOXES or not Run:IsStudio() then return end
    local s=Scope.new()
    local part=Instance.new("Part")
    part.Name="CombatQuery"
    part.Color=Color3.new(1,0,0)
    part.Transparency=.85
    part.Material=Enum.Material.Neon
    part.Size=size
    part.CFrame=cf
    part.Anchored=true
    part.CanCollide=false
    part.CanTouch=false
    part.CanQuery=false
    part.Parent=workspace
    s.add(part)
    task.delay(.08,s.clear)
end
function Spatial.new(actors)
    local function ray(from,delta)
        if delta.Magnitude<.001 then return nil end
        local params=RaycastParams.new()
        local ignore={}
        for model in pairs(actors) do table.insert(ignore,model) end
        params.FilterDescendantsInstances=ignore
        params.FilterType=Enum.RaycastFilterType.Exclude
        params.RespectCanCollide=true
        return workspace:Raycast(from,delta,params)
    end
    local function box(owner,cf,size,origin,radius,forward)
        debugBox(cf,size)
        local params=OverlapParams.new()
        params.FilterType=Enum.RaycastFilterType.Exclude
        params.FilterDescendantsInstances={owner.model}
        local seen,list={},{}
        for _,part in ipairs(workspace:GetPartBoundsInBox(cf,size,params)) do
            local other=actors[part.Parent]
            if other and other~=owner and not seen[other] and other.hum.Health>0 then
                seen[other]=true
                local d=other.root.Position-origin
                if (not radius or d.Magnitude<=radius)
                    and (not forward or d:Dot(forward)>=d.Magnitude*.5)
                    and not ray(origin,d) then table.insert(list,other) end
            end
        end
        table.sort(list,function(a,b)
            return (a.root.Position-origin).Magnitude<(b.root.Position-origin).Magnitude
        end)
        return list
    end
    local function area(a,pos,r,forward)
        return box(a,CFrame.new(pos),Vector3.one*(r*2),pos,r,forward)
    end
    local function line(a,cf,depth,width,height)
        return box(a,cf*CFrame.new(0,0,-depth/2),Vector3.new(width,height,depth),cf.Position)
    end
    return {ray=ray,box=box,area=area,line=line}
end
return Spatial

```

## 6. ServerScriptService.CombatServer.Moves — ModuleScript

```luau
local Moves={}
local function safePoint(e,origin,delta)
    local hit=e.space.ray(origin,delta)
    if hit then return origin+delta.Unit*math.max(0,hit.Distance-2) end
    return origin+delta
end
local function relocate(e,a,destination,look)
    local start=a.root.Position
    local point=safePoint(e,start,destination-start)
    local floor=e.space.ray(point+Vector3.yAxis,Vector3.new(0,-10,0))
    if floor and not e.space.ray(point,Vector3.yAxis*2) then
        a.root.CFrame=CFrame.lookAt(point,point+e.flat(look))
        a.root.AssemblyLinearVelocity=Vector3.zero
        return true
    end
    return false
end
local function burst(e,a,cf,r,weight)
    e.fx(a,"Detonate","ShockwaveRing",cf,{radius=r,weight=weight or "Heavy"})
end
local function hold(e,a,c,b)
    local token=b.escape or 0
    c.held[b]=token
    local att=Instance.new("Attachment")
    att.Parent=b.root
    local align=Instance.new("AlignPosition")
    align.Mode=Enum.PositionAlignmentMode.OneAttachment
    align.Attachment0=att
    align.MaxVelocity=c.move.kind=="charge" and 72 or 100
    align.MaxForce=100000
    align.Responsiveness=c.move.kind=="charge" and 38 or 65
    align.Position=(a.root.CFrame*CFrame.new(0,0,-3)).Position
    align.Parent=b.root
    local conn=game:GetService("RunService").Heartbeat:Connect(function()
        if align.Parent then
            align.Position=safePoint(e,a.root.Position,a.root.CFrame.LookVector*3)
        end
    end)
    local released=false
    local function free()
        if released then return end
        released=true
        conn:Disconnect()
        align:Destroy()
        att:Destroy()
        if b.release==free then b.release=nil end
    end
    b.release=free
    c.scope.add(free)
end
local function release(e,a,c)
    for b,token in pairs(c.held) do
        if e.actors[b.model]==b and (b.escape or 0)==token and b.release then
            b.release()
            e.hit(a,b,c.move,{committed=true,weight="Heavy"})
            e.fx(a,"Throw","SlashArc",a.root.CFrame)
        end
    end
end
function Moves.begin(e,a,c)
    local k=c.move.kind
    if k=="m1" then
        local target=e.airLink(a,e.clock())
        local dir=e.flat(c.cf.LookVector)
        local lift=0
        if target then
            local delta=target.root.Position-a.root.Position
            dir=e.flat(delta)
            a.root.CFrame=CFrame.lookAt(a.root.Position,a.root.Position+dir)
            lift=math.clamp(delta.Y*8+target.root.AssemblyLinearVelocity.Y*.25,-20,60)
        end
        e.force(a,dir*12+Vector3.yAxis*lift,.08,true)
    elseif k=="dash" then
        local dir=({Left=-c.cf.RightVector,Right=c.cf.RightVector,Back=-c.cf.LookVector,
            Front=c.cf.LookVector})[c.dir] or c.cf.LookVector
        e.force(a,e.flat(dir)*72,.19,true)
        e.fx(a,c.action,"ShockwaveRing",c.cf,{radius=5,weight="Light"})
    elseif k=="slam" then
        e.force(a,Vector3.yAxis*(e.airLink(a,e.clock()) and -32 or 26),.06)
    elseif k=="nova" then
        e.fx(a,c.action,"Domain",c.cf,{radius=30,duration=.8})
    elseif k=="beam" then
        e.fx(a,c.action,"Domain",c.cf*CFrame.new(0,0,-2),{radius=1.7,duration=c.move.startup})
    elseif k=="counter" then
        e.fx(a,c.action,"Aura",c.cf,{duration=1.2})
    end
end
local function projectile(e,a,c,t)
    local m=c.move
    local prev=c.distance or 0
    local distance=m.range*math.clamp((t-c.open)/m.active,0,1)
    if not c.distance then
        e.fx(a,m.name,"Projectile",c.cf,{length=m.range,duration=m.active,slash=m.kind=="wave"})
    end
    local base=c.cf*CFrame.new(0,0,-prev)
    local wall=e.space.ray(base.Position,base.LookVector*(distance-prev))
    if wall then distance=prev+wall.Distance end
    local list=e.space.line(a,base,math.max(.1,distance-prev),m.width*c.scale,5)
    local b=list[1]
    if b or wall or t>=c.close then
        local pos=b and b.root.Position or (c.cf*CFrame.new(0,0,-distance)).Position
        e.fx(a,"Detonate","Impact",CFrame.new(pos),{radius=m.kind=="bolt" and 6 or 3})
        if m.kind=="bolt" then
            for _,target in ipairs(e.space.area(a,pos,6)) do
                if a.cast~=c then break end
                e.hit(a,target,m,{ranged=true,origin=pos})
            end
        elseif b then e.hit(a,b,m,{ranged=true}) end
        if b and m.kind=="bolt" and a.cast==c then
            c.finish=t+m.endLag
            a.model:SetAttribute("ReadyAt",c.finish)
        end
        c.done=true
    end
    c.distance=distance
end
function Moves.tick(e,a,c,t)
    local m=c.move
    local k=m.kind
    local first=not c.started
    local last=t>=c.close
    local cf=a.root.CFrame
    local r=(m.range or 0)*c.scale
    c.started=true
    if k=="wave" or k=="bolt" then projectile(e,a,c,t) return end
    if k=="dash" or k=="counter" then return end
    if first then
        if k=="titan" then e.buff(a,15,25) c.done=true return end
        if k=="colossus" then e.buff(a,12,30) r=r*1.3 end
        if k=="meteor" or k=="pierce" or k=="charge" then
            local speed=({meteor=72,pierce=94,charge=52})[k]
            e.force(a,e.flat(cf.LookVector)*speed,m.active,true)
        elseif k=="blink" then
            local target=e.space.area(a,cf.Position,r)[1]
            if not target then c.done=true return end
            local goal=target.root.Position-e.flat(target.root.CFrame.LookVector)*3
            if e.space.ray(target.root.Position,goal-target.root.Position) or not relocate(e,a,goal,target.root.Position-goal) then c.done=true return end
            cf=a.root.CFrame
        elseif k=="snare" then
            local center=safePoint(e,cf.Position,e.flat(cf.LookVector)*8)
            local ground=e.space.ray(center,Vector3.new(0,-24,0))
            if ground then center=ground.Position+Vector3.yAxis*.15 end
            table.insert(e.zones,{owner=a,center=center,move=m,start=t,next=t,count=0})
            e.fx(a,m.name,"Rune",CFrame.new(center),{duration=3,radius=r})
            c.done=true
            return
        end
        if k=="upper" then e.fx(a,m.name,"UpwardStreak",cf*CFrame.new(0,0,-4))
        elseif k=="quake" or k=="beam" then
            local wall=e.space.ray(cf.Position,cf.LookVector*r)
            c.limit=wall and wall.Distance or r
            e.fx(a,m.name,"EnergyBeam",cf,{length=c.limit,width=m.width*c.scale,ground=k=="quake",weight="Heavy"})
        elseif k=="repel" or k=="slam" or k=="nova" or k=="colossus" or k=="spin" then
            burst(e,a,k=="nova" and c.cf or cf,r,c.state=="UsingUltimate" and "Ultimate" or "Heavy")
        elseif k~="flurry" then
            e.fx(a,c.action,"SlashArc",cf,{radius=k=="tempo" and 14 or 4})
        end
    end
    if c.aligned then
        local goal=safePoint(e,cf.Position,e.flat(cf.LookVector)*3.4)
        for b in pairs(c.aligned) do
            if e.actors[b.model]~=b or t>=b.stun or t<b.immune or b.release then
                c.aligned[b]=nil
            else
                local delta=goal-b.root.Position
                if delta.Magnitude<16 and not e.space.ray(b.root.Position,delta) then
                    local planar=Vector3.new(delta.X,0,delta.Z)
                    b.root.AssemblyLinearVelocity=e.flat(planar)*math.min(32,planar.Magnitude*16)
                        +Vector3.yAxis*b.root.AssemblyLinearVelocity.Y
                end
            end
        end
    end
    if k=="flurry" then
        c.index=c.index or 0
        while c.index<5 and t>=c.open+c.index*.13 and a.cast==c do
            local b=c.target or e.space.line(a,cf,r,m.width,7)[1]
            if not b or e.actors[b.model]~=b or (b.root.Position-cf.Position).Magnitude>10
                or e.space.ray(cf.Position,b.root.Position-cf.Position) then c.done=true return end
            c.index=c.index+1
            local final=c.index==5
            e.fx(a,m.name,"SlashArc",cf,{side=c.index%2==0 and -1 or 1,kick=final})
            local ok=e.hit(a,b,m,final and {} or {push=0,lift=0,fall=0})
            if not ok then c.done=true return end
            c.target=b
            c.aligned={[b]=true}
        end
        c.done=c.index==5
        return
    end
    if k=="grab" and not first then
        if last then release(e,a,c) c.done=true end
        return
    end
    if k=="spin" and not (first or last) then return end
    if k=="spin" and last then c.seen={} end
    local list
    local pos=k=="nova" and c.cf.Position or cf.Position
    local radial=k=="slam" or k=="repel" or k=="nova" or k=="spin" or k=="colossus"
    if radial or k=="tempo" then
        list=e.space.area(a,pos,r,k=="tempo" and cf.LookVector or nil)
    else
        local depth=k=="blink" and 7 or c.limit or r
        list=e.space.line(a,cf,math.max(.05,depth),m.width*c.scale,7*c.scale)
    end
    if k=="m1" then
        local target=e.airLink(a,t)
        if target and not table.find(list,target) then
            local offset=cf:PointToObjectSpace(target.root.Position)
            if math.abs(offset.X)<=m.width*.5 and offset.Z<0 and -offset.Z<=r+1 then
                table.insert(list,target)
            end
        end
    end
    for _,b in ipairs(list) do
        if a.cast~=c then return end
        if not c.seen[b] then
            c.seen[b]=true
            if k=="grab" or k=="charge" then
                if k=="charge" or (first and not next(c.held)) then
                    local caught=e.hit(a,b,m,{damage=0,guardDamage=m.damage,push=0,lift=0,fall=0,stun=c.close-t+.08})
                    if caught then
                        hold(e,a,c,b)
                        if k=="grab" then
                            c.close=t+.4
                            c.finish=c.close+m.endLag
                            last=false
                            break
                        end
                    end
                end
            elseif k=="spin" and not last then
                if e.hit(a,b,m,{push=0,lift=0,fall=0}) then
                    c.aligned=c.aligned or {}
                    c.aligned[b]=true
                end
            else
                local ok=e.hit(a,b,m,{origin=radial and pos or nil,ranged=k=="beam" or k=="nova" or k=="quake",
                    finisher=k=="m1" and m.ragdoll>0,weight=c.state=="UsingUltimate" and "Ultimate" or nil})
                if k=="tempo" and ok then
                    e.fx(b,m.name,"Hitstop",b.root.CFrame,{source=a.model,duration=.08,weight="Ultimate"})
                end
            end
        end
    end
    if a.cast~=c then return end
    if k=="tempo" then
        relocate(e,a,pos+cf.LookVector*r,cf.LookVector)
        burst(e,a,cf,25,"Ultimate")
        c.done=true
    elseif last then
        if k=="charge" or k=="grab" then release(e,a,c) end
        c.done=true
    end
end
function Moves.zones(e,t)
    for i=#e.zones,1,-1 do
        local z=e.zones[i]
        if t>=z.next and z.count<5 then
            z.count=z.count+1
            z.next=z.start+z.count*.6
            local center=z.center+Vector3.yAxis*2
            for _,b in ipairs(e.space.area(z.owner,center,12)) do
                if e.hit(z.owner,b,z.move,{ranged=true,origin=center,push=-3}) then
                    b.slow=math.max(b.slow,t+.62)
                end
            end
        end
        if z.count>=5 then table.remove(e.zones,i) end
    end
end
return Moves

```

## 7. ServerScriptService.CombatServer.Engine — ModuleScript

```luau
local Shared=game.ReplicatedStorage.Combat
local Kits=require(Shared.CharacterConfigs)
local Scope=require(Shared.Scope)
local Ragdoll=require(script.Parent.Ragdoll)
local Spatial=require(script.Parent.Spatial)
local Moves=require(script.Parent.Moves)
local Engine={}
local clock=function() return workspace:GetServerTimeNow() end
local function attr(a,key,v)
    if a.model:GetAttribute(key)~=v then a.model:SetAttribute(key,v) end
end
local function flat(v)
    local d=Vector3.new(v.X,0,v.Z)
    return d.Magnitude>.001 and d.Unit or Vector3.new(0,0,-1)
end
function Engine.new(remote)
    local actors={}
    local e={actors=actors,space=Spatial.new(actors),zones={},flat=flat,clock=clock}
    function e.fx(a,action,kind,cf,extra)
        local data=extra or {}
        data.action=action
        data.vfxType=kind
        data.character=a.model
        data.position=cf.Position
        data.cframe=cf
        data.color=data.color or a.kit.color
        for _,p in ipairs(game.Players:GetPlayers()) do
            local root=p.Character and p.Character:FindFirstChild("HumanoidRootPart")
            if root and (root.Position-cf.Position).Magnitude<=180 then remote:FireClient(p,data) end
        end
    end
    local function meter(a,n)
        a.meter=math.clamp(n,0,100)
        attr(a,"Meter",a.meter)
    end
    local function own(a,force)
        if force==a.owned then return end
        if a.root.Parent and a.root:CanSetNetworkOwnership() then
            if force or not a.player then a.root:SetNetworkOwner(nil)
            else a.root:SetNetworkOwnershipAuto() end
            a.owned=force
        end
    end
    function e.stop(a)
        if a.motion then
            a.motion.clear()
            a.motion=nil
            a.velocity=nil
            if a.brake and a.root.Parent then
                local v=a.root.AssemblyLinearVelocity
                a.root.AssemblyLinearVelocity=Vector3.new(0,v.Y,0)
            end
            a.brake=false
        end
    end
    function e.force(a,velocity,seconds,brake)
        e.stop(a)
        own(a,true)
        local s=Scope.new()
        a.brake=brake
        a.motion=s
        a.motionEnd=clock()+seconds
        local att=Instance.new("Attachment")
        att.Parent=a.root
        s.add(att)
        local lv=Instance.new("LinearVelocity")
        lv.Attachment0=att
        lv.RelativeTo=Enum.ActuatorRelativeTo.World
        lv.MaxForce=math.max(40000,a.root.AssemblyMass*6000)
        lv.VectorVelocity=velocity
        a.velocity=lv
        lv.Parent=a.root
        s.add(lv)
    end
    function e.cancel(a)
        local cast=a.cast
        if cast then
            a.cast=nil
            attr(a,"ReadyAt",0)
            cast.scope.clear()
            e.stop(a)
        end
    end
    local function stand(a)
        if a.restore then a.restore() a.restore=nil end
    end
    function e.refresh(a,t)
        if t>=a.fall then stand(a) end
        local state="Idle"
        if a.hum.Health<=0 then state="Dead"
        elseif t<a.fall then state="Ragdolled"
        elseif t<a.stun then state="Stunned"
        elseif a.cast then state=a.cast.state
        elseif a.block then state="Blocking" end
        a.state=state
        attr(a,"State",state)
        local speed=a.buff>t and a.style=="Brawler" and 22 or a.kit.walkSpeed
        if t<a.slow then speed=speed*.42 end
        if state=="Blocking" then speed=speed*.38
        elseif state~="Idle" then speed=0 end
        if a.hum.WalkSpeed~=speed then a.hum.WalkSpeed=speed end
        a.hum.AutoRotate=state=="Idle" or state=="Blocking"
        if a.jumpEnabled~=(state=="Idle") then
            a.jumpEnabled=state=="Idle"
            a.hum:SetStateEnabled(Enum.HumanoidStateType.Jumping,a.jumpEnabled)
            a.hum.JumpPower=a.jumpEnabled and a.jumpPower or 0
            a.hum.JumpHeight=a.jumpEnabled and a.jumpHeight or 0
        end
        own(a,a.motion~=nil or a.restore~=nil or a.cast~=nil or t<a.stun)
    end
    function e.stun(a,duration,fall)
        local t=clock()
        if a.release then
            a.release()
            a.escape=(a.escape or 0)+1
        end
        e.cancel(a)
        e.stop(a)
        a.block=false
        a.pending=nil
        a.airTarget=nil
        a.combo=0
        a.stun=math.max(a.stun,t+duration)
        if fall>0 then
            a.fall=math.max(a.fall,t+fall)
            own(a,true)
            if not a.restore then a.restore=Ragdoll.start(a.model,a.hum) end
        end
        e.refresh(a,t)
    end
    local function damage(a,b,amount,kind,weight)
        if not b.dummy then amount=math.min(b.hum.Health,amount) end
        if amount>0 then
            meter(a,a.meter+amount)
            meter(b,b.meter+amount*.65)
            if not b.dummy then b.hum.Health=math.max(0,b.hum.Health-amount) end
        end
        e.fx(b,kind,kind=="GuardBreak" and "GuardBreak" or "HitFlash",b.root.CFrame,
            {damage=amount,weight=weight,source=a.model,color=a.kit.color})
    end
    function e.airLink(a,t)
        local b=a.airTarget
        if not b or t>=a.airUntil or actors[b.model]~=b or b.hum.Health<=0
            or t<b.immune or t>=math.max(b.stun,b.fall) then return nil end
        local delta=b.root.Position-a.root.Position
        if math.abs(delta.Y)>14 or Vector3.new(delta.X,0,delta.Z).Magnitude>8
            or e.space.ray(a.root.Position,delta) then return nil end
        return b
    end
    -- Returns true only for a clean impact that can start a grab or pull.
    function e.hit(a,b,m,opt)
        opt=opt or {}
        local t=clock()
        if actors[b.model]~=b or actors[a.model]~=a or a==b or b.hum.Health<=0
            or a.hum.Health<=0 or t<b.immune then return false end
        if not opt.committed and not opt.ranged and b.cast and b.cast.move.kind=="counter"
            and t>=b.cast.open and t<b.cast.close and not b.cast.used then
            local counter=b.cast
            counter.used=true
            counter.close=t
            counter.finish=t+counter.move.endLag
            e.fx(b,"Parry","GuardBreak",b.root.CFrame,{weight="Heavy",source=a.model})
            e.hit(b,a,counter.move,{committed=true})
            return false
        end
        local amount=(opt.damage or m.damage)*(a.style=="Brawler" and a.buff>t and 1.25 or 1)
        local guard=b.block and not opt.committed
        if guard and not m.blockBreak then
            if t-b.blockAt<=.15 then
                b.blockAt=-math.huge
                e.stun(a,.48,0)
                e.fx(b,"Parry","GuardBreak",b.root.CFrame,{weight="Light",source=a.model})
            else damage(a,b,(opt.guardDamage or amount)*.2,"Guard","Light") end
            return false
        end
        local armor=(b.cast and b.cast.move.kind=="charge" and t<b.cast.close)
            or (b.style=="Vanguard" and b.buff>t and m.kind=="m1" and not opt.finisher)
        if armor and not guard then
            damage(a,b,amount,"Hit","Light")
            return false
        end
        if amount>0 then
            b.comboHitCount=b.comboHitCount+1
            b.lastHitTime=t
        end
        local decay=.75^math.max(0,b.comboHitCount-8)
        local fall=(opt.fall or m.ragdoll)*decay
        local stun=(guard and 1.5 or opt.stun or m.stun)*decay
        if m.kind=="m1" and fall==0 then b.m1Lock=t+stun end
        if stun>0 or fall>0 then e.stun(b,stun,fall) end
        local push,lift=opt.push or m.push,opt.lift or m.lift
        if m.kind=="upper" or m.kind=="quake" then
            a.airTarget=b
            a.airUntil=t+.85
        elseif m.kind=="m1" and e.airLink(a,t)==b then
            if opt.finisher then
                push,lift=6,-75
                a.airTarget=nil
            else
                b.fall=0
                stand(b)
                local gap=a.root.Position.Y-b.root.Position.Y
                lift=math.clamp(18+gap*5,4,32)
                e.force(a,Vector3.yAxis*18,.115,true)
                a.airUntil=t+.58
            end
        end
        if push~=0 or lift~=0 then
            local direction=opt.origin and flat(b.root.Position-opt.origin) or flat(a.root.CFrame.LookVector)
            e.force(b,direction*push+Vector3.yAxis*lift,.115,m.kind=="m1" and not opt.finisher)
        end
        damage(a,b,amount,guard and "GuardBreak" or "Hit",
            guard and "GuardBreak" or opt.weight or (fall>0 and "Heavy" or "Light"))
        return true
    end
    function e.buff(a,seconds,heal)
        a.buff=clock()+seconds
        a.hum.Health=math.min(a.hum.MaxHealth,a.hum.Health+heal)
        attr(a,"BuffUntil",a.buff)
        e.fx(a,"Awaken","Aura",a.root.CFrame,{duration=seconds,weight="Ultimate"})
    end
    local function configure(a,name)
        local ratio=a.hum.Health/a.hum.MaxHealth
        a.pending=nil
        a.airTarget=nil
        a.style=name
        a.kit=Kits[name]
        a.hum.MaxHealth=a.kit.maxHealth
        a.hum.Health=a.hum.MaxHealth*ratio
        a.combo=0
        a.buff=0
        meter(a,0)
        attr(a,"Style",name)
        attr(a,"BuffUntil",0)
        e.refresh(a,clock())
    end
    function e.remove(model)
        local a=actors[model]
        if not a then return end
        if a.release then a.release() end
        actors[model]=nil
        e.cancel(a)
        e.stop(a)
        stand(a)
        a.scope.clear()
        attr(a,"State","Dead")
        for i=#e.zones,1,-1 do
            if e.zones[i].owner==a then table.remove(e.zones,i) end
        end
    end
    function e.add(model,player,name,dummy)
        local hum=model:FindFirstChildOfClass("Humanoid")
        local root=model:FindFirstChild("HumanoidRootPart")
        if not hum or not root or actors[model] or hum.Health<=0 then return end
        local a={model=model,jumpPower=hum.JumpPower,jumpHeight=hum.JumpHeight,root=root,hum=hum,player=player,dummy=dummy,scope=Scope.new(),
            cd={},block=false,blockAt=-math.huge,lastGuard=-math.huge,stun=0,fall=0,
            comboHitCount=0,lastHitTime=-math.huge,m1Lock=0,immune=0,slow=0,lastM1=0,lastSwitch=0,combo=0}
        actors[model]=a
        hum.BreakJointsOnDeath=false
        configure(a,name)
        a.scope.add(hum.Died:Connect(function() e.remove(model) end))
        a.scope.add(model.Destroying:Connect(function() e.remove(model) end))
        return a
    end
    local function cooldown(a,key,sec,t)
        a.cd[key]=t+sec
        attr(a,"CD_"..key,t+sec)
    end
    function e.steer(a,yaw)
        local c=a and a.cast
        if not c or c.move.kind~="dash" or not a.velocity or clock()>=c.close then return end
        if c.dir~="Left" and c.dir~="Right" then return end
        local right=CFrame.Angles(0,yaw,0).RightVector
        a.velocity.VectorVelocity=right*(c.dir=="Right" and 72 or -72)
    end
    function e.input(a,key,dir,yaw)
        local t=clock()
        if not a or a.hum.Health<=0 then return false end
        if key=="Release" then
            a.block=false
            e.refresh(a,t)
            return true
        end
        e.refresh(a,t)
        local locked=a.state=="Stunned" or a.state=="Ragdolled"
        if a.block then return false end
        local c=a.cast
        local special=key:match("^[1-4]$")~=nil
        if key=="AirJump" then
            local target=e.airLink(a,t)
            if locked or not target or a.jumped then return false end
            a.jumped=true
            e.force(a,Vector3.yAxis*math.clamp((target.root.Position.Y-a.root.Position.Y)*7,18,55),.12,true)
            return true
        end
        if locked and (key~="Dash" or t<a.m1Lock) then return false end
        if c then
            local cancel=special and c.move.kind=="m1" and a.combo>=3
            local ready=cancel and math.max(c.close,c.finish-.15) or c.finish
            if ready>t then
                if ready-t>.2 or not (special or key=="M1" or key=="Dash") then return false end
                if (a.cd[key] or 0)>ready then return false end
                a.pending={key=key,dir=dir,yaw=yaw,at=ready,expires=t+.2}
                return true
            end
            if (a.cd[key] or 0)>t then return false end
            if t<c.finish and not cancel then return false end
            e.cancel(a)
        end
        a.pending=nil
        if Kits[key] then
            if a.style==key or t<a.lastSwitch+2 or a.buff>t then return false end
            for _,zone in ipairs(e.zones) do
                if zone.owner==a then return false end
            end
            a.lastSwitch=t
            configure(a,key)
            return true
        end
        if key=="Block" then
            a.block=true
            -- A held guard only gets one parry window. Repeated taps cannot extend it.
            a.blockAt=t-a.lastGuard>=.45 and t or -math.huge
            a.lastGuard=t
            e.refresh(a,t)
            return true
        end
        local m,state,action
        state="Attacking"
        if key=="Dash" then
            local cd=locked and "Evasive" or "Dash"
            if t<(a.cd[cd] or 0) then return false end
            cooldown(a,cd,locked and 20 or 2,t)
            if locked then
                if a.release then a.release() end
                a.stun=0
                a.fall=0
                stand(a)
                a.immune=t+.3
                a.escape=(a.escape or 0)+1
            end
            state="Dashing"
            action=cd
            m={kind="dash",startup=0,active=.19,endLag=.06}
        elseif key=="M1" then
            a.combo=t-a.lastM1>1 and 1 or a.combo%4+1
            a.lastM1=t
            local last=a.combo==4
            m={kind="m1",startup=last and .17 or .105,active=.095,endLag=last and .43 or .115,
                damage=a.kit.m1Damage,range=6,width=5.5,push=last and 57 or 5,lift=last and 15 or 0,
                ragdoll=last and 1.05 or 0,stun=.52,blockBreak=false}
            action="M1_"..a.combo
        elseif key=="G" then
            if a.meter<100 or a.buff>t then return false end
            meter(a,0)
            state="UsingUltimate"
            m=a.kit.ultimate
            action=m.name
        elseif key:match("^[1-4]$") then
            if t<(a.cd[key] or 0) then return false end
            m=a.kit.moves[tonumber(key)]
            if m.kind=="beam" and a.combo>0 and t-a.lastM1<.5 then
                m=table.clone(m)
                m.startup=.26
            end
            cooldown(a,key,m.cooldown,t)
            action=m.name
        else return false end
        if special or key=="G" then a.combo=0 end
        if m.kind=="upper" or m.kind=="quake" then a.jumped=false end
        local start=t+m.startup
        local c={move=m,state=state,action=action,scope=Scope.new(),open=start,close=start+m.active,
            finish=start+m.active+m.endLag,seen={},held={},cf=a.root.CFrame,dir=dir,
            scale=a.style=="Vanguard" and a.buff>t and 1.3 or 1}
        a.cast=c
        attr(a,"ReadyAt",c.finish)
        e.refresh(a,t)
        e.fx(a,action,"Windup",c.cf,{duration=c.finish-t,startup=m.startup,key=key})
        Moves.begin(e,a,c)
        if yaw then e.steer(a,yaw) end
        return true
    end
    function e.step()
        local t=clock()
        for model,a in pairs(actors) do
            if not model:IsDescendantOf(workspace) or not a.root.Parent or a.hum.Health<=0 then
                e.remove(model)
            else
                if t-math.max(a.stun,a.fall,a.lastHitTime)>=1.5 then a.comboHitCount=0 end
                if a.motion and t>=a.motionEnd then e.stop(a) end
                local c=a.cast
                if c and t>=c.open and not c.done then Moves.tick(e,a,c,t) end
                if a.cast and t>=a.cast.finish then e.cancel(a) end
                local q=a.pending
                if q and (not a.cast or t>=q.at) then
                    a.pending=nil
                    if q.at<=q.expires then e.input(a,q.key,q.dir,q.yaw) end
                end
                e.refresh(a,t)
            end
        end
        Moves.zones(e,t)
    end
    return e
end
return Engine

```

## 8. ServerScriptService.CombatServer.Dummy — ModuleScript

```luau
-- An offline R6 rig keeps the training target independent of avatar services.
local function build(cf)
    local model=Instance.new("Model")
    model.Name="Training Dummy"
    local function part(name,size,offset,color)
        local p=Instance.new("Part")
        p.Name=name
        p.Size=size
        p.CFrame=cf*CFrame.new(offset)
        p.Color=color
        p.Material=Enum.Material.SmoothPlastic
        p.CanCollide=name=="Torso" or name=="Head"
        p.Parent=model
        return p
    end
    local dark=Color3.fromRGB(39,46,65)
    local mint=Color3.fromRGB(78,221,189)
    local root=part("HumanoidRootPart",Vector3.new(2,2,1),Vector3.zero,dark)
    root.Transparency=1
    model.PrimaryPart=root
    local torso=part("Torso",root.Size,Vector3.zero,dark)
    local head=part("Head",Vector3.new(2,1,1),Vector3.new(0,1.5,0),mint)
    local function joint(name,p,q,offset)
        local j=Instance.new("Motor6D")
        j.Name=name
        j.Part0=p
        j.Part1=q
        j.C0=CFrame.new(offset)
        j.C1=q.CFrame:ToObjectSpace(p.CFrame*j.C0)
        j.Parent=p
    end
    joint("RootJoint",root,torso,Vector3.zero)
    joint("Neck",torso,head,Vector3.yAxis)
    for _,side in ipairs({-1,1}) do
        local label=side<0 and "Left" or "Right"
        local arm=part(label.." Arm",Vector3.new(1,2,1),Vector3.new(1.5*side,0,0),mint)
        local leg=part(label.." Leg",arm.Size,Vector3.new(.5*side,-2,0),dark)
        joint(label.." Shoulder",torso,arm,Vector3.new(side,.6,0))
        joint(label.." Hip",torso,leg,Vector3.new(.5*side,-1,0))
    end
    local h=Instance.new("Humanoid")
    h.DisplayName="Training Dummy • ∞"
    h.HealthDisplayType=Enum.HumanoidHealthDisplayType.AlwaysOn
    h.DisplayDistanceType=Enum.HumanoidDisplayDistanceType.Subject
    h.NameDisplayDistance=90
    h.HealthDisplayDistance=90
    h.Parent=model
    model.Parent=workspace
    return model
end
return function(engine)
    local marker=workspace:FindFirstChild("DummySpawn")
    local spawn=workspace:FindFirstChildWhichIsA("SpawnLocation",true)
    local home=marker and marker.CFrame*CFrame.new(0,3,0)
        or (spawn and spawn.CFrame or CFrame.new())*CFrame.new(0,4,-12)*CFrame.Angles(0,math.pi,0)
    local model=build(home)
    engine.add(model,nil,"Brawler",true)
    local elapsed=0
    return game:GetService("RunService").Heartbeat:Connect(function(dt)
        elapsed=elapsed+dt
        if elapsed<1 then return end
        elapsed=0
        local a=engine.actors[model]
        if not a or (a.root.Position-home.Position).Magnitude>95 then
            engine.remove(model)
            model:Destroy()
            model=build(home)
            engine.add(model,nil,"Brawler",true)
        elseif a.state=="Idle" and not a.motion and (a.root.Position-home.Position).Magnitude>4 then
            a.hum:MoveTo(home.Position)
        end
    end)
end

```

## 9. ServerScriptService.CombatServer.Server — Script

```luau
local Players=game:GetService("Players")
local Shared=game.ReplicatedStorage:WaitForChild("Combat")
local Scope=require(Shared.Scope)
local Kits=require(Shared.CharacterConfigs)
local life=Scope.new()
local function event(name)
    local r=Instance.new("RemoteEvent")
    r.Name=name
    r.Parent=Shared
    life.add(r)
    return r
end
local vfx=event("CombatVFXEvent")
local input=event("CombatInput")
local engine=require(script.Parent.Engine).new(vfx)
local sessions={}
local function leave(p)
    local s=sessions[p]
    if s then
        sessions[p]=nil
        s.scope.clear()
        if s.model then engine.remove(s.model) end
    end
end
local function join(p)
    if sessions[p] then return end
    local s={style="Brawler",scope=Scope.new(),tokens=24,last=os.clock(),serial=0}
    sessions[p]=s
    local function spawn(model)
        if s.model then engine.remove(s.model) end
        s.model=model
        s.serial=0
        local root=model:WaitForChild("HumanoidRootPart",10)
        local hum=model:WaitForChild("Humanoid",10)
        if root and hum and sessions[p]==s and s.model==model and p.Character==model then
            if not hum:FindFirstChildOfClass("Animator") then Instance.new("Animator",hum) end
            engine.add(model,p,s.style,false)
        end
    end
    s.scope.add(p.CharacterAdded:Connect(spawn))
    s.scope.add(p.CharacterRemoving:Connect(function(model)
        if s.model==model then s.model=nil end
        engine.remove(model)
    end))
    if p.Character then task.spawn(spawn,p.Character) end
end
life.add(Players.PlayerAdded:Connect(join))
life.add(Players.PlayerRemoving:Connect(leave))
for _,p in ipairs(Players:GetPlayers()) do join(p) end
local command=Instance.new("TextChatCommand")
command.Name="ResonanceCharacter"
command.PrimaryAlias="/char"
command.Parent=game:GetService("TextChatService")
life.add(command)
life.add(command.Triggered:Connect(function(source,text)
    if not source then return end
    local p=Players:GetPlayerByUserId(source.UserId)
    local s=sessions[p]
    local wanted=text:match("^%S+%s+(%a+)%s*$")
    if not s or not wanted then return end
    for name in pairs(Kits) do
        if name:lower()==wanted:lower() and engine.input(engine.actors[s.model],name) then
            s.style=name
            break
        end
    end
end))
local allowed={Steer=true,AirJump=true,Dash=true,M1=true,G=true,Block=true,Release=true,["1"]=true,["2"]=true,["3"]=true,["4"]=true}
local directions={Front=true,Back=true,Left=true,Right=true}
life.add(input.OnServerEvent:Connect(function(p,model,serial,key,dir,yaw)
    local s=sessions[p]
    if not s or model~=s.model or model~=p.Character or type(serial)~="number"
        or serial%1~=0 or serial<=s.serial or serial>2147483647
        or type(key)~="string" or not allowed[key] or type(dir)~="string" or not directions[dir] then return end
    if yaw~=nil and (type(yaw)~="number" or not (math.abs(yaw)<=math.pi+.001)) then return end
    local now=os.clock()
    s.tokens=math.min(24,s.tokens+(now-s.last)*15)
    s.last=now
    if s.tokens<1 and key~="Release" then return end
    s.tokens=math.max(0,s.tokens-1)
    s.serial=serial
    if key=="Steer" then
        if yaw then engine.steer(engine.actors[model],yaw) end
        return
    end
    local ok=engine.input(engine.actors[model],key,dir,yaw)
    input:FireClient(p,model,serial,key,ok)
end))
life.add(game:GetService("RunService").Heartbeat:Connect(function() engine.step() end))
life.add(require(script.Parent.Dummy)(engine))
life.add(script.Destroying:Connect(function()
    for p in pairs(sessions) do leave(p) end
    for model in pairs(engine.actors) do engine.remove(model) end
    life.clear()
end))

```

## 10. StarterPlayer.StarterPlayerScripts.CombatClient.Camera — ModuleScript

```luau
--!strict
local Run=game:GetService("RunService")
local Camera={}
local power:{[string]:number}={Light=.65,Heavy=1.9,GuardBreak=2.6,Ultimate=3.8}
function Camera.new(scope)
    local pos,vel=Vector3.zero,Vector3.zero
    local rng=Random.new()
    local frozen=0
    local snapshot:CFrame?=nil
    local last:CFrame?=nil
    local base:CFrame?=nil
    local function undo()
        local cam=workspace.CurrentCamera
        if cam and last and base and cam.CFrame==last then cam.CFrame=base end
        last=nil
    end
    Run:BindToRenderStep("ResonanceUndo",Enum.RenderPriority.Camera.Value-1,undo)
    Run:BindToRenderStep("ResonanceSpring",Enum.RenderPriority.Camera.Value+1,function(dt)
        local cam=workspace.CurrentCamera
        if not cam then return end
        base=cam.CFrame
        if os.clock()<frozen then
            snapshot=snapshot or cam.CFrame
            cam.CFrame=snapshot :: CFrame
        else
            snapshot=nil
            local h=math.min(dt,.08)
            local n=math.ceil(h*120)+1
            for _=1,n do
                vel=vel-(pos*1250+vel*30)*(h/n)
                pos=pos+vel*(h/n)
            end
            cam.CFrame=cam.CFrame*CFrame.new(pos)*CFrame.Angles(-pos.Y*.33,pos.X*.3,pos.Z*.25)
        end
        last=cam.CFrame
    end)
    scope.add(function()
        Run:UnbindFromRenderStep("ResonanceUndo")
        Run:UnbindFromRenderStep("ResonanceSpring")
        undo()
    end)
    return function(weight:string?,scale:number,stop:number?)
        local w=(power[weight or "Light"] or 1)*scale
        vel=vel+Vector3.new(rng:NextNumber(-1,1),1,rng:NextNumber(-1,1))*w
        if vel.Magnitude>8 then vel=vel.Unit*8 end
        if stop then frozen=math.max(frozen,os.clock()+stop) end
    end
end
return Camera

```

## 11. StarterPlayer.StarterPlayerScripts.CombatClient.Effects — ModuleScript

```luau
local Shared=game.ReplicatedStorage.Combat
local Assets=require(Shared.AssetConfig)
local Scope=require(Shared.Scope)
local Tween=game:GetService("TweenService")
local player=game.Players.LocalPlayer
local Effects={}
local white=Color3.new(1,1,1)
local tau=math.pi*2
function Effects.new(life)
    local folder=Instance.new("Folder")
    folder.Name="ResonanceLocalFX"
    folder.Parent=workspace
    life.add(folder)
    local shake=require(script.Parent.Camera).new(life)
    local active,projectiles={},{}
    local function temporary(duration)
        local s=Scope.new()
        active[s]=true
        s.add(function() active[s]=nil end)
        task.delay(duration,s.clear)
        return s
    end
    life.add(function() for s in pairs(active) do s.clear() end end)
    local function part(s,cf,size,color,shape)
        local p=Instance.new("Part")
        p.Anchored=true
        p.CanCollide=false
        p.CanTouch=false
        p.CanQuery=false
        p.CastShadow=false
        p.Material=Enum.Material.Neon
        p.Color=color
        p.CFrame=cf
        p.Size=size
        p.Shape=shape or Enum.PartType.Block
        p.Parent=folder
        s.add(p)
        return p
    end
    local function tween(s,obj,duration,properties,style)
        local t=Tween:Create(obj,TweenInfo.new(duration,style or Enum.EasingStyle.Quad,Enum.EasingDirection.Out),properties)
        s.add(t)
        t:Play()
    end
    local function sound(s,root,key)
        local id=Assets.Sounds[key]
        if not id or id==Assets.Empty then
            if key~="Parry" then return end
            id=Assets.ParryFallback
        end
        local snd=Instance.new("Sound")
        snd.SoundId=id
        snd.Volume=.58
        snd.RollOffMaxDistance=95
        snd.Parent=root
        s.add(snd)
        snd:Play()
    end
    local function ring(s,cf,r,color,time,stationary)
        local count=24
        for i=1,count do
            local basis=cf*CFrame.Angles(0,tau*i/count,0)
            local initial=stationary and r or r*.16
            local p=part(s,basis*CFrame.new(0,0,-initial),Vector3.new(initial*.27,.12,.18),color)
            if stationary then
                p.Transparency=.22
                tween(s,p,time,{Transparency=.85})
            else
                tween(s,p,time,{CFrame=basis*CFrame.new(0,0,-r),Size=Vector3.new(r*.27,.04,.06),Transparency=1})
            end
        end
    end
    local function number(s,p,amount,color)
        local anchor=part(s,CFrame.new(p),Vector3.one*.1,color)
        anchor.Transparency=1
        local gui=Instance.new("BillboardGui")
        gui.Size=UDim2.fromOffset(140,54)
        gui.AlwaysOnTop=true
        gui.StudsOffsetWorldSpace=Vector3.new(math.random(-12,12)*.1,2,0)
        gui.Parent=anchor
        local label=Instance.new("TextLabel")
        label.Size=UDim2.fromScale(1,1)
        label.Font=Enum.Font.GothamBlack
        label.BackgroundTransparency=1
        label.TextSize=amount>=15 and 32 or 23
        label.TextColor3=color
        label.TextStrokeTransparency=.22
        label.Text="−"..tostring(math.round(amount*100)/100)
        label.Parent=gui
        tween(s,gui,.72,{StudsOffsetWorldSpace=gui.StudsOffsetWorldSpace+Vector3.new(.8,3,0)})
        tween(s,label,.75,{TextTransparency=1,TextStrokeTransparency=1})
    end
    return function(d)
        local k,cf,color=d.vfxType,d.cframe,d.color
        local root=d.character and d.character:FindFirstChild("HumanoidRootPart")
        local duration=d.duration or .32
        local s=temporary(math.max(duration+.1,.85))
        if k=="Domain" or k=="Projectile" then task.delay(duration,s.clear) end
        local mine=player.Character
        local involved=mine and (mine==d.character or mine==d.source)
        if d.weight and workspace.CurrentCamera then
            local dist=(workspace.CurrentCamera.CFrame.Position-d.position).Magnitude
            local scale=involved and 1 or math.max(0,1-dist/35)*.32
            if scale>0 then shake(d.weight,scale,k=="Hitstop" and involved and .08 or nil) end
        end
        if root and (k=="Windup" or k=="HitFlash" or k=="GuardBreak" or k=="Aura") then
            sound(s,root,d.action)
        end
        if k=="SlashArc" then
            local base=cf*CFrame.Angles(0,0,(d.side or 1)*.38)
            for i=-6,6 do
                local basis=base*CFrame.Angles(0,i*.2,0)
                local radius=d.radius or 4
                local p=part(s,basis*CFrame.new(0,0,-radius),Vector3.new(radius*.22,.08,.08+(6-math.abs(i))*.065),color)
                tween(s,p,.17,{CFrame=basis*CFrame.new(0,0,-radius-1.6),Transparency=1})
            end
        elseif k=="ShockwaveRing" or k=="Impact" or k=="Rune" then
            if k=="Impact" and d.character and projectiles[d.character] then projectiles[d.character].clear() end
            local offset=k=="ShockwaveRing" and -2.6 or 0
            ring(s,CFrame.new(d.position+Vector3.yAxis*offset),d.radius,color,duration,k=="Rune")
            if k=="Rune" then ring(s,cf,d.radius*.62,white,duration,true) end
        elseif k=="UpwardStreak" then
            for i=1,5 do
                local start=cf*CFrame.Angles(0,i*tau/5,0)*CFrame.new(0,-1,-1.6)
                local p=part(s,start,Vector3.one*.15,color)
                local a,b=Instance.new("Attachment",p),Instance.new("Attachment",p)
                b.Position=Vector3.yAxis*8
                local beam=Instance.new("Beam")
                beam.Attachment0=a
                beam.Attachment1=b
                beam.Width0=.58
                beam.Width1=0
                beam.FaceCamera=true
                beam.Color=ColorSequence.new(color,white)
                beam.Parent=p
                tween(s,p,.22,{CFrame=start*CFrame.new(0,6,0),Transparency=1})
                tween(s,beam,.22,{Width0=0})
            end
        elseif k=="GuardBreak" then
            local base=cf*CFrame.Angles(math.pi/2,0,0)
            local tint=d.action=="Parry" and Color3.fromRGB(105,255,247) or Color3.fromRGB(255,177,78)
            ring(s,base,4,tint,.22)
            for i=1,12 do
                local axis=base*CFrame.Angles(0,i*tau/12,0)
                local shard=part(s,axis*CFrame.new(0,0,-1),Vector3.new(.12,.12,1.7),white)
                tween(s,shard,.26,{CFrame=axis*CFrame.new(0,0,-5)*CFrame.Angles(.5,.45,0),Transparency=1})
            end
        elseif k=="Aura" or k=="HitFlash" then
            if root then
                local h=Instance.new("Highlight")
                h.Adornee=d.character
                h.DepthMode=Enum.HighlightDepthMode.Occluded
                h.FillColor=k=="Aura" and color or white
                h.OutlineColor=color
                h.FillTransparency=k=="Aura" and .76 or .15
                h.Parent=folder
                s.add(h)
                if k=="HitFlash" then
                    tween(s,h,.1,{FillTransparency=1,OutlineTransparency=1})
                    task.delay(.1,function() h:Destroy() end)
                else
                    local light=Instance.new("PointLight")
                    light.Color=color
                    light.Range=9
                    light.Brightness=1.8
                    light.Parent=root
                    s.add(light)
                    s.add(d.character.Destroying:Connect(s.clear))
                end
            end
        elseif k=="Domain" then
            local p=part(s,cf,Vector3.one,color,Enum.PartType.Ball)
            p.Transparency=.58
            tween(s,p,duration,{Size=Vector3.one*d.radius*2,Transparency=.9},Enum.EasingStyle.Linear)
        elseif k=="Projectile" then
            if d.character then
                projectiles[d.character]=s
                s.add(function() if projectiles[d.character]==s then projectiles[d.character]=nil end end)
            end
            local size=d.slash and Vector3.new(7,.35,1) or Vector3.one*2
            local p=part(s,cf,size,color,Enum.PartType.Ball)
            local a,b=Instance.new("Attachment",p),Instance.new("Attachment",p)
            a.Position=Vector3.yAxis*.75
            b.Position=-a.Position
            local trail=Instance.new("Trail")
            trail.Attachment0=a
            trail.Attachment1=b
            trail.Lifetime=.15
            trail.Color=ColorSequence.new(white,color)
            trail.Parent=p
            tween(s,p,duration,{CFrame=cf*CFrame.new(0,0,-d.length)},Enum.EasingStyle.Linear)
        elseif k=="EnergyBeam" then
            local p=part(s,cf*CFrame.new(0,d.ground and -2 or 0,-d.length/2),
                Vector3.new(d.width,d.ground and 1 or 3,math.max(.1,d.length)),color)
            tween(s,p,.27,{Size=Vector3.new(.05,.05,p.Size.Z),Transparency=1})
        end
        if d.damage and d.damage>0 then number(s,d.position,d.damage,d.action=="Guard" and color or white) end
    end
end
return Effects

```

## 12. StarterPlayer.StarterPlayerScripts.CombatClient.Pose — ModuleScript

```luau
local Shared=game.ReplicatedStorage.Combat
local Assets=require(Shared.AssetConfig)
local Run=game:GetService("RunService")
local Pose={}
function Pose.new(life)
    local playing={}
    local function stop(model)
        local p=playing[model]
        if not p then return end
        playing[model]=nil
        if p.track then p.track:Stop(.06) p.track:Destroy() end
        for j,offset in pairs(p.applied) do
            if j.Parent then j.Transform=j.Transform*offset:Inverse() end
        end
    end
    local function play(model,key,action,duration,startup)
        if not model then return end
        stop(model)
        local p={key=key,action=action,elapsed=0,duration=duration,startup=startup,applied={},bones={}}
        playing[model]=p
        local h=model:FindFirstChildOfClass("Humanoid")
        local animator=h and h:FindFirstChildOfClass("Animator")
        local id=Assets.Animations[action]
        if animator and id and id~=Assets.Empty then
            local clip=Instance.new("Animation")
            clip.AnimationId=id
            local ok,track=pcall(function() return animator:LoadAnimation(clip) end)
            clip:Destroy()
            if ok then
                p.track=track
                track.Priority=Enum.AnimationPriority.Action
                track:Play(.04)
                return
            end
        end
        for _,j in ipairs(model:GetDescendants()) do
            if j:IsA("Motor6D") then p.bones[j.Name:gsub(" ","")]=j end
        end
    end
    life.add(Run.PreAnimation:Connect(function()
        for _,p in pairs(playing) do
            for j,offset in pairs(p.applied) do
                if j.Parent then j.Transform=j.Transform*offset:Inverse() end
            end
            table.clear(p.applied)
        end
    end))
    life.add(Run.PreSimulation:Connect(function(dt)
        for model,p in pairs(playing) do
            local state=model:GetAttribute("State")
            if not model.Parent or state=="Dead" or p.elapsed>=p.duration
                or (p.key~="Dash" and (state=="Ragdolled" or state=="Stunned")) then
                stop(model)
            elseif p.key=="Block" and state~="Blocking" and p.elapsed>.28 then
                stop(model)
            elseif p.freeze and os.clock()<p.freeze then
                for j,offset in pairs(p.saved or {}) do
                    if j.Parent then j.Transform=j.Transform*offset p.applied[j]=offset end
                end
            else
                p.elapsed=p.elapsed+dt
                if p.track then
                    if p.freeze then p.track:AdjustSpeed(1) p.freeze=nil end
                else
                    local function bend(name,x,y,z)
                        local j=p.bones[name]
                        if not j or not j.Enabled then return end
                        local offset=j.C0.Rotation:Inverse()*CFrame.Angles(x,y,z)*j.C0.Rotation
                        j.Transform=j.Transform*offset
                        p.applied[j]=offset
                    end
                    local t=p.elapsed
                    local peak=math.max(.065,p.startup)
                    local w=math.clamp(t/peak,0,1)*(1-math.clamp((t-peak)/(p.duration-peak+.001),0,1))
                    w=math.sin(w*math.pi*.5)
                    local side=(p.action=="M1_1" or p.action=="M1_3") and -1 or 1
                    local heavy=p.action=="M1_4"
                    local both=p.key=="G" or p.action=="Ground Slam" or p.action=="Earthshatter"
                    if p.action=="Flurry Barrage" then
                        side=math.sin((t-peak)*math.pi/.13+1.57)>0 and 1 or -1
                        w=math.abs(math.cos((t-peak)*math.pi/.13))
                    end
                    local lean,twist=-.2*w,side*.5*w
                    local left,right=.52*w,.52*w
                    local spread=0
                    if p.key=="Dash" then lean=-.63*w left=-w right=w
                    elseif p.key=="Block" then left=1.36 right=1.36 spread=.38
                    elseif both then left=2.7*w right=left spread=.28*w twist=0
                    elseif p.action=="Tempest Spin" then twist=math.pi*2*t/p.duration spread=1.45*w
                    else
                        local reach=(p.action=="Rising Uppercut" and 2.58 or 1.65)*w
                        if side<0 then left=reach else right=reach end
                        if heavy then lean=-.46*w twist=.94*w end
                        if p.action=="M1_3" then spread=.65*w end
                    end
                    bend(p.bones.Waist and "Waist" or "RootJoint",lean,twist,0)
                    bend("LeftShoulder",left,0,-spread)
                    bend("RightShoulder",right,0,spread)
                    bend("LeftElbow",math.max(0,1.4-left)*w,0,0)
                    bend("RightElbow",math.max(0,1.4-right)*w,0,0)
                    if p.action=="Flurry Barrage" and t>=.52 then
                        bend("RightHip",1.75*math.sin(math.pi*math.clamp((t-.52)/.29,0,1)),0,0)
                    end
                end
            end
        end
    end))
    life.add(function() for model in pairs(playing) do stop(model) end end)
    local function freeze(model,seconds)
        local p=playing[model]
        if p then
            p.saved=table.clone(p.applied)
            p.freeze=os.clock()+seconds
            if p.track then p.track:AdjustSpeed(0) end
        end
    end
    return {play=play,stop=stop,freeze=freeze}
end
return Pose

```

## 13. StarterPlayer.StarterPlayerScripts.CombatClient.Hud — ModuleScript

```luau
local Kits=require(game.ReplicatedStorage.Combat.CharacterConfigs)
local player=game.Players.LocalPlayer
local HUD={}
local white=Color3.fromRGB(240,245,250)
local dark=Color3.fromRGB(17,21,33)
local function make(kind,parent,props)
    local o=Instance.new(kind)
    for key,v in pairs(props) do o[key]=v end
    o.Parent=parent
    return o
end
local function frame(parent,x,y,w,h,color)
    return make("Frame",parent,{Position=UDim2.fromScale(x,y),Size=UDim2.fromScale(w,h),
        BackgroundColor3=color,BorderSizePixel=0})
end
local function label(parent,x,y,w,h,size)
    return make("TextLabel",parent,{Position=UDim2.fromScale(x,y),Size=UDim2.fromScale(w,h),
        Text="",TextColor3=white,BackgroundTransparency=1,Font=Enum.Font.GothamBold,
        TextSize=size,TextWrapped=true,ZIndex=4})
end
function HUD.new(life)
    local gui=make("ScreenGui",player:WaitForChild("PlayerGui"),{Name="ResonanceHUD",ResetOnSpawn=false})
    life.add(gui)
    local panel=make("Frame",gui,{AnchorPoint=Vector2.new(.5,1),Position=UDim2.new(.5,0,1,-18),
        Size=UDim2.new(.94,0,0,156),BackgroundColor3=dark,BackgroundTransparency=.14,BorderSizePixel=0})
    make("UISizeConstraint",panel,{MaxSize=Vector2.new(520,156)})
    make("UICorner",panel,{CornerRadius=UDim.new(0,12)})
    local name=label(panel,.025,.025,.61,.14,13)
    name.TextXAlignment=Enum.TextXAlignment.Left
    local dash=label(panel,.62,.025,.355,.14,12)
    dash.TextXAlignment=Enum.TextXAlignment.Right
    local track=Color3.fromRGB(49,56,74)
    local hp=frame(frame(panel,.025,.19,.95,.056,track),0,0,1,1,Color3.fromRGB(81,226,166))
    local meter=frame(panel,.025,.29,.95,.043,track)
    local charge=frame(meter,0,0,0,1,white)
    local glow=make("UIStroke",meter,{Thickness=2,Enabled=false})
    local ult=label(panel,.025,.347,.95,.15,13)
    local slots={}
    for i=1,4 do
        local f=frame(panel,.025+(i-1)*.24,.53,.23,.41,track)
        local shade=frame(f,0,1,1,0,Color3.new(0,0,0))
        shade.AnchorPoint=Vector2.new(0,1)
        shade.BackgroundTransparency=.33
        shade.ZIndex=3
        slots[i]={shade=shade,button=label(f,.02,.035,.96,.29,12),title=label(f,.03,.32,.94,.64,13)}
    end
    local health,meterValue=1,0
    local previous
    local counter=frame(gui,.045,.42,0,0,dark)
    counter.Size=UDim2.fromOffset(156,78)
    counter.BackgroundTransparency=1
    local count=label(counter,0,0,1,.63,34)
    local total=label(counter,0,.62,1,.36,18)
    local scale=make("UIScale",counter,{Scale=1})
    local hits,sum,last=0,0,-math.huge
    local owner
    life.add(game:GetService("RunService").RenderStepped:Connect(function(dt)
        local model=player.Character
        local elapsed=os.clock()-last
        counter.Visible=model==owner and elapsed<2.2
        if counter.Visible then
            scale.Scale=1+.18*math.exp(-elapsed*15)
            local fade=math.clamp((elapsed-2)*5,0,1)
            count.TextTransparency=fade
            total.TextTransparency=fade
            count.TextStrokeTransparency=.4+.6*fade
            total.TextStrokeTransparency=.4+.6*fade
        end
        local hum=model and model:FindFirstChildOfClass("Humanoid")
        local key=model and model:GetAttribute("Style")
        local kit=Kits[key]
        gui.Enabled=hum~=nil and kit~=nil
        if not gui.Enabled then return end
        local now=workspace:GetServerTimeNow()
        local function remaining(k) return math.max(0,(model:GetAttribute("CD_"..k) or 0)-now) end
        local state=model:GetAttribute("State") or "Idle"
        local amount=model:GetAttribute("Meter") or 0
        local buff=(model:GetAttribute("BuffUntil") or 0)-now
        local alpha=1-math.exp(-15*dt)
        health=health+(hum.Health/hum.MaxHealth-health)*alpha
        meterValue=meterValue+(amount/100-meterValue)*alpha
        hp.Size=UDim2.fromScale(health,1)
        charge.Size=UDim2.fromScale(meterValue,1)
        if previous~=key then
            previous=key
            charge.BackgroundColor3=kit.color
            glow.Color=kit.color
            for i,slot in ipairs(slots) do slot.title.Text=kit.moves[i].name end
        end
        name.Text=string.format("%s   %d/%d   ·   %s",key,math.ceil(hum.Health),hum.MaxHealth,state)
        local escape=state=="Stunned" or state=="Ragdolled"
        local delay=remaining(escape and "Evasive" or "Dash")
        dash.Text="[Q] "..(escape and "Escape" or "Dash")..(delay>0 and string.format(" %.1f",delay) or "")
        glow.Enabled=amount>=100 and buff<=0
        glow.Transparency=.35+.3*math.sin(now*6)
        ult.TextColor3=glow.Enabled and kit.color or white
        ult.Text=kit.ultimate.name.."   "..(buff>0 and string.format("%.1fs",buff)
            or glow.Enabled and "[G] READY" or string.format("%d%%",math.floor(amount)))
        for i,slot in ipairs(slots) do
            local left=remaining(tostring(i))
            slot.shade.Size=UDim2.fromScale(1,math.min(1,left/kit.moves[i].cooldown))
            slot.button.TextColor3=left>0 and white or kit.color
            slot.button.Text="["..i.."]"..(left>0 and string.format("  %.1f",left) or "")
        end
    end))
    return function(amount)
        local now=os.clock()
        if now-last>=2 or owner~=player.Character then hits,sum=0,0 end
        owner=player.Character
        hits,sum,last=hits+1,sum+amount,now
        count.Text=hits..(hits==1 and " HIT" or " HITS")
        total.Text=string.format("%g DMG",sum)
        total.TextColor3=Color3.fromRGB(115,255,224)
    end
end
return HUD

```

## 14. StarterPlayer.StarterPlayerScripts.CombatClient.Client — LocalScript

```luau
local Players=game:GetService("Players")
local Run=game:GetService("RunService")
local UIS=game:GetService("UserInputService")
local player=Players.LocalPlayer
local shared=game.ReplicatedStorage:WaitForChild("Combat")
local Kits=require(shared:WaitForChild("CharacterConfigs"))
local life=require(shared:WaitForChild("Scope")).new()
local input=shared:WaitForChild("CombatInput")
local remote=shared:WaitForChild("CombatVFXEvent")
local pose=require(script.Parent:WaitForChild("Pose")).new(life)
local effect=require(script.Parent:WaitForChild("Effects")).new(life)
local recordHit=require(script.Parent:WaitForChild("Hud")).new(life)
local keys={[Enum.KeyCode.Q]="Dash",[Enum.KeyCode.F]="Block",[Enum.KeyCode.G]="G",
    [Enum.KeyCode.One]="1",[Enum.KeyCode.Two]="2",[Enum.KeyCode.Three]="3",[Enum.KeyCode.Four]="4"}
local serial,combo,lastPunch,ready,lastBlock=0,0,0,0,0
local held,guard=false,false
local queue,prediction
-- Observe replicated guard state on remote rigs and late-streamed characters.
local watchers={}
local function observe(other)
    if other==player or watchers[other] then return end
    local group=require(shared.Scope).new()
    watchers[other]=group
    local disconnect
    local function bind(model)
        if disconnect then disconnect:Disconnect() end
        local function changed()
            if model:GetAttribute("State")=="Blocking" then
                pose.play(model,"Block","Block",3600,.08)
            end
        end
        disconnect=model:GetAttributeChangedSignal("State"):Connect(changed)
        changed()
    end
    group.add(function() if disconnect then disconnect:Disconnect() end end)
    group.add(other.CharacterAdded:Connect(bind))
    if other.Character then bind(other.Character) end
end
local function forget(other)
    if watchers[other] then watchers[other].clear() watchers[other]=nil end
end
life.add(Players.PlayerAdded:Connect(observe))
life.add(Players.PlayerRemoving:Connect(forget))
life.add(function() for other in pairs(watchers) do forget(other) end end)
for _,other in ipairs(Players:GetPlayers()) do observe(other) end
local steerUntil,nextSteer=0,0
local function cameraYaw()
    local look=workspace.CurrentCamera.CFrame.LookVector
    return math.atan2(-look.X,-look.Z)
end
local function direction(model)
    local root=model:FindFirstChild("HumanoidRootPart")
    local hum=model:FindFirstChildOfClass("Humanoid")
    if not root or not hum then return "Front" end
    local d=CFrame.Angles(0,cameraYaw(),0):VectorToObjectSpace(hum.MoveDirection)
    if UIS:IsKeyDown(Enum.KeyCode.A) then return "Left" end
    if UIS:IsKeyDown(Enum.KeyCode.D) then return "Right" end
    if math.abs(d.X)>math.abs(d.Z) then return d.X>0 and "Right" or "Left" end
    return d.Z>0 and "Back" or "Front"
end
local function send(key)
    local model=player.Character
    if not model then return end
    serial=serial+1
    local dir=direction(model)
    if key=="Dash" and (dir=="Left" or dir=="Right") then
        steerUntil=os.clock()+.26
    end
    input:FireServer(model,serial,key,dir,cameraYaw())
end
local function release()
    if guard then
        guard=false
        send("Release")
        if player.Character then pose.stop(player.Character) end
    end
end
local function clear()
    release()
    held=false
    queue=nil
    prediction=nil
    combo=0
    ready=0
    steerUntil=0
end
life.add(player.CharacterRemoving:Connect(clear))
life.add(UIS.WindowFocusReleased:Connect(clear))
life.add(UIS.TextBoxFocused:Connect(clear))
life.add(UIS.InputBegan:Connect(function(io,processed)
    if processed or UIS:GetFocusedTextBox() then return end
    local key=io.UserInputType==Enum.UserInputType.MouseButton1 and "M1" or keys[io.KeyCode]
    if io.KeyCode==Enum.KeyCode.Space then send("AirJump") end
    if key=="Block" then guard=true
    elseif key then
        if key=="M1" then held=true end
        queue={key=key,expires=os.clock()+.2}
    end
end))
life.add(UIS.InputEnded:Connect(function(io)
    if io.UserInputType==Enum.UserInputType.MouseButton1 then held=false end
    if io.KeyCode==Enum.KeyCode.F then release() end
end))
life.add(Run.Heartbeat:Connect(function()
    local model=player.Character
    if not model then return end
    local kit=Kits[model:GetAttribute("Style")]
    local state=model:GetAttribute("State")
    if not kit or not state or state=="Dead" then return end
    local t=os.clock()
    if t<steerUntil and t>=nextSteer then
        send("Steer")
        nextSteer=t+1/30
    end
    if queue and queue.expires<t then queue=nil end
    if prediction and prediction.action=="Arcane Bolt" and t-prediction.time>.16 then
        ready=math.min(ready,t+math.max(0,(model:GetAttribute("ReadyAt") or 0)-workspace:GetServerTimeNow()))
    end
    local key=queue and queue.key or (held and "M1" or nil)
    local locked=state=="Stunned" or state=="Ragdolled"
    local escaping=locked and key=="Dash"
    local now=workspace:GetServerTimeNow()
    local remaining=(model:GetAttribute("ReadyAt") or 0)-now
    local special=key and key:match("^[1-4]$")
    local cancel=special and prediction and (prediction.action=="M1_3" or prediction.action=="M1_4")
    local early=cancel and (combo==4 and .15 or .115) or 0
    local busy=state=="Attacking" or state=="Dashing" or state=="UsingUltimate"
    if not escaping then
        if locked or state=="Blocking" then return end
        if busy and (remaining>early+.045 or guard or key=="G") then return end
        if t<ready-early-.045 then return end
    end
    if guard and not escaping then
        if t-lastBlock>.18 then
            lastBlock=t
            send("Block")
            pose.play(model,"Block","Block",3600,.08)
        end
        return
    end
    if not key then return end
    local cd=escaping and "Evasive" or key
    if (model:GetAttribute("CD_"..cd) or 0)>now then return end
    if key=="G" and ((model:GetAttribute("Meter") or 0)<100 or (model:GetAttribute("BuffUntil") or 0)>now) then return end
    local action,duration,startup
    if key=="M1" then
        combo=t-lastPunch>1 and 1 or combo%4+1
        lastPunch=t
        action="M1_"..combo
        duration=combo==4 and .695 or .315
        startup=combo==4 and .17 or .105
    elseif key=="Dash" then
        action=cd
        duration=.25
        startup=.06
    else
        local fromPunch=combo>0 and t-lastPunch<.5
        combo=0
        local move=key=="G" and kit.ultimate or kit.moves[tonumber(key)]
        action=move.name
        startup=fromPunch and move.kind=="beam" and .26 or move.startup
        duration=startup+move.active+move.endLag
    end
    queue=nil
    send(key)
    ready=t+duration+math.max(0,remaining-early)
    prediction={serial=serial,action=action,time=t}
    pose.play(model,key,action,duration,startup)
end))
life.add(input.OnClientEvent:Connect(function(model,n,key,accepted)
    if model~=player.Character or accepted then return end
    if key=="Block" then pose.stop(model) return end
    if prediction and n==prediction.serial then
        pose.stop(model)
        prediction=nil
        ready=os.clock()+.06
        if key=="M1" then combo=0 end
    end
end))
life.add(remote.OnClientEvent:Connect(function(d)
    if d.source==player.Character and (d.action=="Hit" or d.action=="GuardBreak") and d.damage and d.damage>0 then
        recordHit(d.damage)
    end
    if d.vfxType=="Windup" and d.character then
        local predicted=d.character==player.Character and prediction
            and prediction.action==d.action and os.clock()-prediction.time<.6
        if not predicted then pose.play(d.character,d.key,d.action,d.duration,d.startup) end
        if d.character==player.Character and d.key=="M1" then combo=tonumber(d.action:sub(-1)) or 0 end
    elseif d.vfxType=="Hitstop" then
        pose.freeze(d.character,d.duration)
        pose.freeze(d.source,d.duration)
    end
    effect(d)
end))
life.add(script.Destroying:Connect(life.clear))

```
