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
