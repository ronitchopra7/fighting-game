--!strict
type Item = Instance | RBXScriptConnection | (() -> ())
local Scope={}
function Scope.new()
    local items:{Item}={}
    local closed=false
    local function dispose(x:Item)
        if typeof(x)=="RBXScriptConnection" then x:Disconnect()
        elseif typeof(x)=="Instance" then x:Destroy()
        else x() end
    end
    local function add(x:Item)
        if closed then dispose(x) else table.insert(items,x) end
    end
    local function clear()
        if closed then return end
        closed=true
        for i=#items,1,-1 do
            local ok,err=pcall(dispose,items[i])
            if not ok then warn(err) end
        end
        table.clear(items)
    end
    return {add=add,clear=clear}
end
return Scope
