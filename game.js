const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const bgCanvas = document.createElement('canvas');
const bgCtx = bgCanvas.getContext('2d');

let width = canvas.width = window.innerWidth;
let height = canvas.height = window.innerHeight;
let centerX = width / 2;
let centerY = height / 2;

// Процедурный звук (Web Audio API без внешних файлов)
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;

    if (type === 'shoot') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now); osc.stop(now + 0.08);
    } else if (type === 'boom') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(25, now + 0.25);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now); osc.stop(now + 0.25);
    } else if (type === 'buy') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.06);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now); osc.stop(now + 0.14);
    }
}

// Генерация постапокалиптического асфальта с трещинами
function generateBackground() {
    bgCanvas.width = width;
    bgCanvas.height = height;
    bgCtx.fillStyle = '#252729';
    bgCtx.fillRect(0, 0, width, height);

    for (let i = 0; i < 500; i++) {
        bgCtx.fillStyle = Math.random() > 0.5 ? '#1e2022' : '#2e3134';
        const s = 4 + Math.random() * 14;
        bgCtx.fillRect(Math.random() * width, Math.random() * height, s, s);
    }
    bgCtx.strokeStyle = '#16181a';
    bgCtx.lineWidth = 2;
    for (let i = 0; i < 35; i++) {
        let x = Math.random() * width, y = Math.random() * height;
        bgCtx.beginPath();
        bgCtx.moveTo(x, y);
        for (let s = 0; s < 5; s++) {
            x += (Math.random() - 0.5) * 70;
            y += (Math.random() - 0.5) * 70;
            bgCtx.lineTo(x, y);
        }
        bgCtx.stroke();
    }
}

let gameState = 'MENU';
let score = 0, money = 50, lastTime = 0, bannerTimer = 0;
let shakeTime = 0, shakeIntensity = 0;
let bullets = [], zombies = [], particles = [], stains = [], mines = [], autoTurrets = [];

const mouse = { x: centerX, y: centerY, isDown: false };
const turret = {
    hp: 100, maxHp: 100, shield: 0, maxShield: 100,
    damage: 12, fireRate: 0.16, angle: 0, recoil: 0, fireTimer: 0
};
const wave = { num: 1, toSpawn: 0, interval: 1.4, timer: 0, waitTimer: 0, isWaiting: false };

const shopCatalog = [
    { id: 'dmg', title: 'Усиление калибра', desc: '+6 к урону основного пулемета', cost: 50,
      buy: () => { turret.damage += 6; shopCatalog[0].cost = Math.round(shopCatalog[0].cost * 1.4); } },
    { id: 'spd', title: 'Охлаждение ствола', desc: '+15% к скорострельности', cost: 60,
      buy: () => { turret.fireRate = Math.max(0.05, turret.fireRate * 0.85); shopCatalog[1].cost = Math.round(shopCatalog[1].cost * 1.45); } },
    { id: 'arm', title: 'Укрепление бункера', desc: '+30 к максимальной прочности', cost: 55,
      buy: () => { turret.maxHp += 30; turret.hp += 30; shopCatalog[2].cost = Math.round(shopCatalog[2].cost * 1.35); } },
    { id: 'med', title: 'Ремкомплект', desc: 'Полное восстановление HP базы', cost: 45,
      buy: () => { turret.hp = turret.maxHp; } },
    { id: 'tur', title: 'Авто-турель (орбита)', desc: 'Автоматический дрон (макс. 4)', cost: 130,
      buy: () => { if (autoTurrets.length < 4) { autoTurrets.push({ angle: autoTurrets.length * 1.57, cd: 0 }); shopCatalog[4].cost = Math.round(shopCatalog[4].cost * 1.6); } } },
    { id: 'bar', title: 'Энерго-баррикада', desc: '+100 прочности кругового щита', cost: 80,
      buy: () => { turret.shield = Math.min(turret.maxShield + 100, turret.shield + 100); turret.maxShield = Math.max(turret.maxShield, turret.shield); } },
    { id: 'min', title: 'Минное заграждение', desc: 'Устанавливает 6 фугасных мин', cost: 70,
      buy: () => { for (let i = 0; i < 6; i++) { const a = Math.random() * Math.PI * 2, r = 80 + Math.random() * 80; mines.push({ x: centerX + Math.cos(a) * r, y: centerY + Math.sin(a) * r }); } } }
];
function showBanner(text) {
    const el = document.getElementById('wave-banner');
    el.textContent = text;
    el.style.opacity = '1';
    bannerTimer = 2.2;
}

function updateHUD() {
    document.getElementById('hp-text').textContent = `${Math.max(0, turret.hp)} / ${turret.maxHp}`;
    document.getElementById('hp-fill').style.width = `${Math.max(0, (turret.hp / turret.maxHp) * 100)}%`;
    document.getElementById('shield-text').textContent = Math.max(0, turret.shield);
    document.getElementById('shield-fill').style.width = turret.maxShield > 0 ? `${Math.min(100, (turret.shield / turret.maxShield) * 100)}%` : '0%';
    document.getElementById('wave-text').textContent = wave.num;
    document.getElementById('enemies-text').textContent = wave.toSpawn + zombies.length;
    document.getElementById('score-text').textContent = score;
    document.getElementById('money-text').textContent = `${money} $`;
    document.getElementById('shop-money').textContent = `${money} $`;
}

function renderShop() {
    const grid = document.getElementById('shop-grid');
    grid.innerHTML = '';
    shopCatalog.forEach(item => {
        const isMaxTurrets = item.id === 'tur' && autoTurrets.length >= 4;
        const canAfford = money >= item.cost && !isMaxTurrets;
        const card = document.createElement('div');
        card.className = `shop-card ${canAfford ? '' : 'disabled'}`;
        card.innerHTML = `<div class="card-info"><h4>${item.title}</h4><p>${item.desc}</p></div>
                          <div class="card-price">${isMaxTurrets ? 'МАКС' : item.cost + ' $'}</div>`;
        card.onclick = () => {
            if (!canAfford) return;
            money -= item.cost;
            item.buy();
            playSound('buy');
            updateHUD();
            renderShop();
        };
        grid.appendChild(card);
    });
}

window.toggleShop = function() {
    if (gameState === 'PLAYING') {
        gameState = 'SHOP';
        mouse.isDown = false;
        renderShop();
        updateHUD();
        document.getElementById('shop-screen').classList.remove('hidden');
    } else if (gameState === 'SHOP') {
        gameState = 'PLAYING';
        lastTime = performance.now();
        document.getElementById('shop-screen').classList.add('hidden');
    }
};

function startWave(n) {
    wave.num = n;
    wave.toSpawn = 8 + n * 4;
    wave.interval = Math.max(0.25, 1.4 - n * 0.08);
    wave.timer = 0.4;
    wave.isWaiting = false;
    updateHUD();
    showBanner(n % 5 === 0 ? `БОСС ВОЛНА ${n}` : `ВОЛНА ${n}`);
}

window.startGame = function() {
    score = 0; money = 50; mouse.isDown = false;
    Object.assign(turret, { hp: 100, maxHp: 100, shield: 0, maxShield: 100, damage: 12, fireRate: 0.16, recoil: 0, fireTimer: 0.2 });
    shopCatalog[0].cost = 50; shopCatalog[1].cost = 60; shopCatalog[2].cost = 55; shopCatalog[4].cost = 130;
    bullets = []; zombies = []; particles = []; stains = []; mines = []; autoTurrets = [];
    generateBackground();

    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('gameover-screen').classList.add('hidden');
    document.getElementById('shop-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');

    gameState = 'PLAYING';
    lastTime = performance.now();
    startWave(1);
};

function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, spd = 60 + Math.random() * 150;
        particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, size: 4 + Math.random() * 4, color, life: 0.35, maxLife: 0.35 });
    }
}

function spawnZombie(isBoss) {
    const r = Math.hypot(centerX, centerY) + 60, a = Math.random() * Math.PI * 2, rnd = Math.random();
    const typeIdx = isBoss ? 3 : (wave.num >= 4 && rnd < 0.22 ? 2 : (wave.num >= 2 && rnd < 0.48 ? 1 : 0));
    const types = [
        { sz: 24, hp: 20 + wave.num * 4, spd: 65 + wave.num * 5, c1: '#4a7c59', c2: '#355e3b', rw: 10 },
        { sz: 18, hp: 15 + wave.num * 3, spd: 110 + wave.num * 6, c1: '#b59f3b', c2: '#857322', rw: 15 },
        { sz: 38, hp: 80 + wave.num * 14, spd: 44 + wave.num * 3, c1: '#2f5233', c2: '#1e3821', rw: 30 },
        { sz: 68, hp: 500 + wave.num * 110, spd: 32, c1: '#800f2f', c2: '#590d22', rw: 180 }
    ];
    const cfg = types[typeIdx];
    zombies.push({
        x: centerX + Math.cos(a) * r, y: centerY + Math.sin(a) * r,
        size: cfg.sz, radius: cfg.sz / 2, hp: cfg.hp, maxHp: cfg.hp,
        speed: cfg.spd, c1: cfg.c1, c2: cfg.c2, reward: cfg.rw, flash: 0, isBoss
    });
}

function update(dt) {
    if (gameState !== 'PLAYING') return;
    if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) document.getElementById('wave-banner').style.opacity = '0';
    if (shakeTime > 0) shakeTime -= dt;

    turret.angle = Math.atan2(mouse.y - centerY, mouse.x - centerX);
    if (turret.recoil > 0) turret.recoil = Math.max(0, turret.recoil - dt * 45);
    if (turret.fireTimer > 0) turret.fireTimer -= dt;

    if (mouse.isDown && turret.fireTimer <= 0) {
        const tx = centerX + Math.cos(turret.angle) * (44 - turret.recoil);
        const ty = centerY + Math.sin(turret.angle) * (44 - turret.recoil);
        bullets.push({ x: tx, y: ty, vx: Math.cos(turret.angle) * 900, vy: Math.sin(turret.angle) * 900, dmg: turret.damage });
        turret.recoil = 6; turret.fireTimer = turret.fireRate; shakeTime = 0.07; shakeIntensity = 3;
        playSound('shoot');
        spawnParticles(tx, ty, '#fcc419', 3);
    }

    autoTurrets.forEach(at => {
        at.angle += dt * 0.9; at.cd -= dt;
        const ax = centerX + Math.cos(at.angle) * 60, ay = centerY + Math.sin(at.angle) * 60;
        if (at.cd <= 0 && zombies.length) {
            let target = zombies[0], minD = 9999;
            zombies.forEach(z => { const d = Math.hypot(z.x - ax, z.y - ay); if (d < minD) { minD = d; target = z; } });
            if (minD < 480) {
                const ang = Math.atan2(target.y - ay, target.x - ax);
                bullets.push({ x: ax, y: ay, vx: Math.cos(ang) * 800, vy: Math.sin(ang) * 800, dmg: Math.ceil(turret.damage * 0.6) });
                at.cd = 0.45;
            }
        }
    });

    if (wave.isWaiting) {
        if ((wave.waitTimer -= dt) <= 0) startWave(wave.num + 1);
    } else if (wave.toSpawn > 0) {
        if ((wave.timer -= dt) <= 0) {
            spawnZombie(wave.num % 5 === 0 && wave.toSpawn === 1);
            wave.toSpawn--; wave.timer = wave.interval; updateHUD();
        }
    } else if (zombies.length === 0) {
        wave.isWaiting = true; wave.waitTimer = 3.2;
        showBanner('ВОЛНА ПРОЙДЕНА! [B] — АРСЕНАЛ');
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i]; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < -100 || b.x > width + 100 || b.y < -100 || b.y > height + 100) bullets.splice(i, 1);
    }

    for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.flash > 0) z.flash -= dt;
        const dx = centerX - z.x, dy = centerY - z.y, dist = Math.hypot(dx, dy);
        if (dist > 0) { z.x += (dx / dist) * z.speed * dt; z.y += (dy / dist) * z.speed * dt; }

        for (let m = mines.length - 1; m >= 0; m--) {
            if (Math.hypot(mines[m].x - z.x, mines[m].y - z.y) < z.radius + 14) {
                const mx = mines[m].x, my = mines[m].y;
                mines.splice(m, 1); shakeTime = 0.25; shakeIntensity = 9; playSound('boom');
                spawnParticles(mx, my, '#ff922b', 20);
                zombies.forEach(oz => { if (Math.hypot(oz.x - mx, oz.y - my) < 95) { oz.hp -= 140; oz.flash = 0.1; } });
                break;
            }
        }

        for (let j = bullets.length - 1; j >= 0; j--) {
            const b = bullets[j];
            if (Math.hypot(b.x - z.x, b.y - z.y) < z.radius + 4) {
                z.hp -= b.dmg; z.flash = 0.08;
                if (!z.isBoss && dist > 0) { z.x -= (dx / dist) * 5; z.y -= (dy / dist) * 5; }
                spawnParticles(b.x, b.y, '#51cf66', 3);
                bullets.splice(j, 1);
                break;
            }
        }

        if (z.hp <= 0) {
            score += z.reward; money += Math.ceil(z.reward * 0.65); updateHUD();
            stains.push({ x: z.x - z.size / 2, y: z.y - z.size / 2, s: z.size });
            if (stains.length > 60) stains.shift();
            spawnParticles(z.x, z.y, z.c1, z.isBoss ? 28 : 10);
            if (z.isBoss) playSound('boom');
            zombies.splice(i, 1); continue;
        }

        if (turret.shield > 0 && dist < 70 + z.radius) {
            turret.shield = Math.max(0, turret.shield - (z.isBoss ? 80 : 15));
            updateHUD(); shakeTime = 0.15; shakeIntensity = 6;
            spawnParticles(z.x, z.y, '#339af0', 10);
            if (!z.isBoss) { zombies.splice(i, 1); continue; }
            else { z.x -= (dx / dist) * 30; z.y -= (dy / dist) * 30; }
        }

        if (dist < 32 + z.radius) {
            turret.hp -= (z.isBoss ? 60 : 12); updateHUD();
            shakeTime = 0.25; shakeIntensity = 10; playSound('boom');
            spawnParticles(z.x, z.y, '#ff6b6b', 14);
            zombies.splice(i, 1);
            if (turret.hp <= 0) {
                gameState = 'GAMEOVER'; mouse.isDown = false;
                document.getElementById('hud').classList.add('hidden');
                document.getElementById('gameover-screen').classList.remove('hidden');
                document.getElementById('final-wave').textContent = wave.num;
                document.getElementById('final-score').textContent = score;
                return;
            }
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]; p.x += p.vx * dt; p.y += p.vy * dt;
        if ((p.life -= dt) <= 0) particles.splice(i, 1);
    }
}

function draw() {
    ctx.save();
    if (shakeTime > 0 && gameState === 'PLAYING') {
        ctx.translate((Math.random() - 0.5) * shakeIntensity * 2, (Math.random() - 0.5) * shakeIntensity * 2);
    }
    ctx.drawImage(bgCanvas, 0, 0);

    ctx.fillStyle = 'rgba(18, 22, 20, 0.65)';
    stains.forEach(s => ctx.fillRect(s.x, s.y, s.s, s.s));

    mines.forEach(m => {
        ctx.fillStyle = '#343a40'; ctx.beginPath(); ctx.arc(m.x, m.y, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff6b6b'; ctx.fillRect(m.x - 2, m.y - 2, 4, 4);
    });

    if (turret.shield > 0) {
        ctx.strokeStyle = 'rgba(51, 154, 240, 0.75)'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(centerX, centerY, 70, 0, Math.PI * 2); ctx.stroke();
    }

    zombies.forEach(z => {
        const h = z.size / 2, hs = z.size * 0.65, hh = hs / 2, es = z.isBoss ? 6 : 3;
        ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(Math.atan2(centerY - z.y, centerX - z.x));
        ctx.fillStyle = z.flash > 0 ? '#fff' : z.c1; ctx.fillRect(-h, -h, z.size, z.size);
        ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.strokeRect(-h, -h, z.size, z.size);
        ctx.fillStyle = z.flash > 0 ? '#eee' : z.c2; ctx.fillRect(-hh, -hh, hs, hs);
        ctx.fillStyle = '#000';
        ctx.fillRect(hh - es - 1, -hh + 3, es, es);
        ctx.fillRect(hh - es - 1, hh - es - 3, es, es);
        ctx.restore();

        if (z.hp < z.maxHp) {
            ctx.fillStyle = '#111'; ctx.fillRect(z.x - h, z.y - h - 8, z.size, 4);
            ctx.fillStyle = '#ff6b6b'; ctx.fillRect(z.x - h, z.y - h - 8, z.size * (z.hp / z.maxHp), 4);
        }
    });

    autoTurrets.forEach(at => {
        const ax = centerX + Math.cos(at.angle) * 60, ay = centerY + Math.sin(at.angle) * 60;
        ctx.fillStyle = '#adb5bd'; ctx.fillRect(ax - 9, ay - 9, 18, 18);
        ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.strokeRect(ax - 9, ay - 9, 18, 18);
    });

    ctx.fillStyle = '#495057'; ctx.fillRect(centerX - 32, centerY - 32, 64, 64);
    ctx.strokeStyle = '#16181a'; ctx.lineWidth = 4; ctx.strokeRect(centerX - 32, centerY - 32, 64, 64);
    ctx.fillStyle = '#343a40'; ctx.fillRect(centerX - 24, centerY - 24, 48, 48);

    ctx.save(); ctx.translate(centerX, centerY); ctx.rotate(turret.angle);
    ctx.fillStyle = '#adb5bd'; ctx.fillRect(-turret.recoil, -7, 44, 14);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.strokeRect(-turret.recoil, -7, 44, 14);
    ctx.fillStyle = '#6c757d'; ctx.fillRect(-16, -16, 32, 32);
    ctx.lineWidth = 3; ctx.strokeRect(-16, -16, 32, 32);
    ctx.restore();

    ctx.fillStyle = '#fcc419';
    bullets.forEach(b => ctx.fillRect(b.x - 4, b.y - 4, 8, 8));

    particles.forEach(p => {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    });
    ctx.restore();
}

function gameLoop(t) {
    if (!lastTime) lastTime = t;
    const dt = Math.min((t - lastTime) / 1000, 0.05);
    lastTime = t;
    update(dt); draw();
    requestAnimationFrame(gameLoop);
}

window.addEventListener('resize', () => { width = canvas.width = window.innerWidth; height = canvas.height = window.innerHeight; centerX = width / 2; centerY = height / 2; generateBackground(); });
window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', e => { if (e.button === 0 && gameState === 'PLAYING') mouse.isDown = true; });
window.addEventListener('mouseup', () => { mouse.isDown = false; });
window.addEventListener('keydown', e => { if (e.code === 'KeyB') window.toggleShop(); });

generateBackground();
requestAnimationFrame(gameLoop);

