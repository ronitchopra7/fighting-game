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
