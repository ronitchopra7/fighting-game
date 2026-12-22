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
