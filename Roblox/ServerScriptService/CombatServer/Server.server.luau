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
