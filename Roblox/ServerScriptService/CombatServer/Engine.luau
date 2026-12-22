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
