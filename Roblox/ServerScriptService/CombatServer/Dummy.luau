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
