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
