# Тортенятко

Сайт сімейної кондитерської й пекарні «Тортенятко» у Стрию: корпусні десерти, макарони, бездріжджовий хліб, кошик, замовлення в Telegram і AI-помічник Тортеня.

- Сайт: https://hristinagladish.github.io/torteniatko/
- Беклог ідей і покращень: https://hristinagladish.github.io/torteniatko/backlog.html

## Як влаштовано

- `index.html`: увесь сайт (сторінки, стилі, скрипти).
- `img/`: фото.
- `netlify/functions/order.js`: надсилає замовлення в Telegram.
- `netlify/functions/ask.js`: AI-помічник Тортеня на Claude.
- Ключі API зберігаються лише в налаштуваннях Netlify, не в коді.

## Беклог

`backlog.json` це список усього, що варто виправити або додати, простою мовою, з кроками і підказками для ШІ. `backlog.html` показує його як дошку з прогресом.

**Правило:** коли щось змінюєш на сайті, онови статус задачі в `backlog.json` (`todo`, `doing`, `done`). Деталі в [AGENTS.md](AGENTS.md).
