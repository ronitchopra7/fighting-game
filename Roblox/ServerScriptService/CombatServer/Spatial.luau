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
