--!strict
export type Move = {
    name:string, cooldown:number, damage:number, blockBreak:boolean,
    startup:number, active:number, endLag:number, kind:string,
    range:number, width:number, push:number, lift:number, ragdoll:number, stun:number
}
export type Kit = {
    maxHealth:number, walkSpeed:number, m1Damage:number, color:Color3,
    moves:{Move}, ultimate:Move
}
local function move(name:string, cd:number, damage:number, breaker:boolean,
    startup:number, active:number, recovery:number, kind:string,
    range:number, width:number, push:number, lift:number, fall:number, stun:number):Move
    return {name=name,cooldown=cd,damage=damage,blockBreak=breaker,
        startup=startup,active=active,endLag=recovery,kind=kind,
        range=range,width=width,push=push,lift=lift,ragdoll=fall,stun=stun}
end
local kits:{[string]:Kit} = {
    Brawler={
        maxHealth=100,walkSpeed=17,m1Damage=4,color=Color3.fromRGB(255,135,62),
        moves={
            move("Meteor Dash",8,18,true,.12,.24,.32,"meteor",6,6,75,14,1.2,.4),
            move("Rising Uppercut",10,14,false,.14,.08,.08,"upper",7,6,4,55,.8,.4),
            move("Ground Slam",12,20,true,.27,.12,.42,"slam",14,0,24,44,.7,.4),
            move("Flurry Barrage",14,4,false,.11,.58,.14,"flurry",8,6,28,9,.65,.28)
        },
        ultimate=move("Titan Surge",0,0,false,0,.28,.18,"titan",0,0,0,0,0,0)
    },
    Blade={
        maxHealth=95,walkSpeed=19,m1Damage=3.5,color=Color3.fromRGB(255,63,105),
        moves={
            move("Crescent Wave",7,12,false,.14,.5,.18,"wave",50,7,9,0,0,.38),
            move("Phantom Step",9,12,false,.09,.1,.12,"blink",35,6,4,0,0,.52),
            move("Severing Lunge",11,16,true,.16,.27,.32,"pierce",8,5,60,12,1,.35),
            move("Tempest Spin",13,9,false,.14,.38,.13,"spin",12,0,28,7,.75,.54)
        },
        ultimate=move("Crimson Tempo",0,35,false,.05,.08,.38,"tempo",25,0,70,15,1,.6)
    },
    Vanguard={
        maxHealth=125,walkSpeed=14,m1Damage=5,color=Color3.fromRGB(255,205,91),
        moves={
            move("Iron Grip",10,18,true,.17,.4,.2,"grab",7,6,44,18,1.5,.45),
            move("Earthshatter",12,20,true,.28,.09,.09,"quake",28,9,5,48,.9,.5),
            move("Unstoppable Charge",13,16,false,.16,.62,.18,"charge",7,7,39,16,1,.45),
            move("Tectonic Counter",15,22,false,0,1.2,.34,"counter",8,0,12,-65,1.4,.55)
        },
        ultimate=move("Colossus Stance",0,0,false,0,.22,.3,"colossus",12,0,36,16,0,.28)
    },
    Arcanist={
        maxHealth=90,walkSpeed=16,m1Damage=3,color=Color3.fromRGB(117,138,255),
        moves={
            move("Arcane Bolt",5,12,false,.16,.52,.1,"bolt",65,2,4,0,0,.72),
            move("Gravity Snare",11,2,false,.2,.1,.22,"snare",12,0,0,0,0,.51),
            move("Pulse Repel",9,10,false,0,.12,.25,"repel",11,0,88,20,.9,.4),
            move("Astral Beam",14,22,true,.5,.12,.38,"beam",75,5,38,8,0,.5)
        },
        ultimate=move("Supernova Domain",0,38,true,.8,.15,.5,"nova",30,0,76,55,1.2,.6)
    }
}
return kits
