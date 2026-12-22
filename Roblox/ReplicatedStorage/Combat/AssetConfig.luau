--!strict
-- Replace any zero with an animation or audio asset authorized for this experience.
-- Keys are move names or universal actions. Keep animations aligned with startup.
local empty="rbxassetid://0"
local animations:{[string]:string}={}
local sounds:{[string]:string}={}
local function add(key:string)
    animations[key]=empty
    sounds[key]=empty
end
for _,key in ipairs({"M1_1","M1_2","M1_3","M1_4","Dash","Evasive","Block",
    "Hit","Guard","Parry","GuardBreak","Awaken","Throw","Detonate"}) do
    add(key)
end
for _,kit in pairs(require(script.Parent.CharacterConfigs)) do
    for _,m in ipairs(kit.moves) do add(m.name) end
    add(kit.ultimate.name)
end
return {Empty=empty,Animations=animations,Sounds=sounds,
    -- Built-in Roblox sound, no uploaded ID needed.
    ParryFallback="rbxasset://sounds/electronicpingshort.wav"}
