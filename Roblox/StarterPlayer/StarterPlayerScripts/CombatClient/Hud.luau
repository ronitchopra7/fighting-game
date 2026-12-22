local Kits=require(game.ReplicatedStorage.Combat.CharacterConfigs)
local player=game.Players.LocalPlayer
local HUD={}
local white=Color3.fromRGB(240,245,250)
local dark=Color3.fromRGB(17,21,33)
local function make(kind,parent,props)
    local o=Instance.new(kind)
    for key,v in pairs(props) do o[key]=v end
    o.Parent=parent
    return o
end
local function frame(parent,x,y,w,h,color)
    return make("Frame",parent,{Position=UDim2.fromScale(x,y),Size=UDim2.fromScale(w,h),
        BackgroundColor3=color,BorderSizePixel=0})
end
local function label(parent,x,y,w,h,size)
    return make("TextLabel",parent,{Position=UDim2.fromScale(x,y),Size=UDim2.fromScale(w,h),
        Text="",TextColor3=white,BackgroundTransparency=1,Font=Enum.Font.GothamBold,
        TextSize=size,TextWrapped=true,ZIndex=4})
end
function HUD.new(life)
    local gui=make("ScreenGui",player:WaitForChild("PlayerGui"),{Name="ResonanceHUD",ResetOnSpawn=false})
    life.add(gui)
    local panel=make("Frame",gui,{AnchorPoint=Vector2.new(.5,1),Position=UDim2.new(.5,0,1,-18),
        Size=UDim2.new(.94,0,0,156),BackgroundColor3=dark,BackgroundTransparency=.14,BorderSizePixel=0})
    make("UISizeConstraint",panel,{MaxSize=Vector2.new(520,156)})
    make("UICorner",panel,{CornerRadius=UDim.new(0,12)})
    local name=label(panel,.025,.025,.61,.14,13)
    name.TextXAlignment=Enum.TextXAlignment.Left
    local dash=label(panel,.62,.025,.355,.14,12)
    dash.TextXAlignment=Enum.TextXAlignment.Right
    local track=Color3.fromRGB(49,56,74)
    local hp=frame(frame(panel,.025,.19,.95,.056,track),0,0,1,1,Color3.fromRGB(81,226,166))
    local meter=frame(panel,.025,.29,.95,.043,track)
    local charge=frame(meter,0,0,0,1,white)
    local glow=make("UIStroke",meter,{Thickness=2,Enabled=false})
    local ult=label(panel,.025,.347,.95,.15,13)
    local slots={}
    for i=1,4 do
        local f=frame(panel,.025+(i-1)*.24,.53,.23,.41,track)
        local shade=frame(f,0,1,1,0,Color3.new(0,0,0))
        shade.AnchorPoint=Vector2.new(0,1)
        shade.BackgroundTransparency=.33
        shade.ZIndex=3
        slots[i]={shade=shade,button=label(f,.02,.035,.96,.29,12),title=label(f,.03,.32,.94,.64,13)}
    end
    local health,meterValue=1,0
    local previous
    local counter=frame(gui,.045,.42,0,0,dark)
    counter.Size=UDim2.fromOffset(156,78)
    counter.BackgroundTransparency=1
    local count=label(counter,0,0,1,.63,34)
    local total=label(counter,0,.62,1,.36,18)
    local scale=make("UIScale",counter,{Scale=1})
    local hits,sum,last=0,0,-math.huge
    local owner
    life.add(game:GetService("RunService").RenderStepped:Connect(function(dt)
        local model=player.Character
        local elapsed=os.clock()-last
        counter.Visible=model==owner and elapsed<2.2
        if counter.Visible then
            scale.Scale=1+.18*math.exp(-elapsed*15)
            local fade=math.clamp((elapsed-2)*5,0,1)
            count.TextTransparency=fade
            total.TextTransparency=fade
            count.TextStrokeTransparency=.4+.6*fade
            total.TextStrokeTransparency=.4+.6*fade
        end
        local hum=model and model:FindFirstChildOfClass("Humanoid")
        local key=model and model:GetAttribute("Style")
        local kit=Kits[key]
        gui.Enabled=hum~=nil and kit~=nil
        if not gui.Enabled then return end
        local now=workspace:GetServerTimeNow()
        local function remaining(k) return math.max(0,(model:GetAttribute("CD_"..k) or 0)-now) end
        local state=model:GetAttribute("State") or "Idle"
        local amount=model:GetAttribute("Meter") or 0
        local buff=(model:GetAttribute("BuffUntil") or 0)-now
        local alpha=1-math.exp(-15*dt)
        health=health+(hum.Health/hum.MaxHealth-health)*alpha
        meterValue=meterValue+(amount/100-meterValue)*alpha
        hp.Size=UDim2.fromScale(health,1)
        charge.Size=UDim2.fromScale(meterValue,1)
        if previous~=key then
            previous=key
            charge.BackgroundColor3=kit.color
            glow.Color=kit.color
            for i,slot in ipairs(slots) do slot.title.Text=kit.moves[i].name end
        end
        name.Text=string.format("%s   %d/%d   ·   %s",key,math.ceil(hum.Health),hum.MaxHealth,state)
        local escape=state=="Stunned" or state=="Ragdolled"
        local delay=remaining(escape and "Evasive" or "Dash")
        dash.Text="[Q] "..(escape and "Escape" or "Dash")..(delay>0 and string.format(" %.1f",delay) or "")
        glow.Enabled=amount>=100 and buff<=0
        glow.Transparency=.35+.3*math.sin(now*6)
        ult.TextColor3=glow.Enabled and kit.color or white
        ult.Text=kit.ultimate.name.."   "..(buff>0 and string.format("%.1fs",buff)
            or glow.Enabled and "[G] READY" or string.format("%d%%",math.floor(amount)))
        for i,slot in ipairs(slots) do
            local left=remaining(tostring(i))
            slot.shade.Size=UDim2.fromScale(1,math.min(1,left/kit.moves[i].cooldown))
            slot.button.TextColor3=left>0 and white or kit.color
            slot.button.Text="["..i.."]"..(left>0 and string.format("  %.1f",left) or "")
        end
    end))
    return function(amount)
        local now=os.clock()
        if now-last>=2 or owner~=player.Character then hits,sum=0,0 end
        owner=player.Character
        hits,sum,last=hits+1,sum+amount,now
        count.Text=hits..(hits==1 and " HIT" or " HITS")
        total.Text=string.format("%g DMG",sum)
        total.TextColor3=Color3.fromRGB(115,255,224)
    end
end
return HUD
