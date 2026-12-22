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
