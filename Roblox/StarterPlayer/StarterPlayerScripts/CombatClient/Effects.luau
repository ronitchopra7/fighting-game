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
