# Адмінка «Тортенятка»: як увімкнути (один раз, ~10 хвилин)

Адмінка: **https://hristinagladish.github.io/torteniatko/admin.html**

Там можна без коду:
- змінювати назви, ціни й описи;
- позначати «немає в наявності» (на сайті товар стає сірим, і його не можна замовити);
- додавати нові десерти з фото;
- додавати новини, дописи й рілси з Instagram, адресу сторінки Facebook;
- змінювати рядок угорі сайту;
- публікувати відгуки одним натиском із повідомлення в Telegram.

Зміни з'являються на сайті приблизно за 1–2 хвилини.

Щоб адмінка запрацювала, потрібні два ключі. Їх створює власниця акаунтів (Христина), бо це доступ до її Google і GitHub.

---

## Крок 1. Ключ входу Google (Client ID)

Він **не секретний**: його бачить кожен браузер. Його можна надіслати Claude в чат.

1. Відкрий https://console.cloud.google.com і увійди своєю поштою Google.
2. Угорі натисни на вибір проєкту, потім **New project**. Назва: `Тортенятко`. Натисни **Create** і вибери цей проєкт.
3. Меню ☰ → **APIs & Services** → **OAuth consent screen** (або **Google Auth Platform** → **Branding**):
   - App name: `Тортенятко адмінка`, User support email: твоя пошта;
   - Audience: **External**;
   - Contact email: твоя пошта → **Create**.
4. У розділі **Audience** натисни **Publish app**. Або додай у **Test users** пошти мами, тата і свою.
5. Меню **Clients** (або **Credentials** → **Create credentials** → **OAuth client ID**):
   - Application type: **Web application**, Name: `Адмінка`;
   - **Authorized JavaScript origins** → **Add URI**: `https://hristinagladish.github.io`. Коли купите домен, додай і його, наприклад `https://tortenyatko.com.ua`;
   - натисни **Create**.
6. Скопіюй **Client ID**: довгий рядок, що закінчується на `.apps.googleusercontent.com`.

Цей рядок треба вписати у два місця:
- у файл `config.js`, у рядок `var GOOGLE_CLIENT_ID = "";` (або просто надішли його Claude);
- у Netlify як `GOOGLE_CLIENT_ID` (див. крок 3).

## Крок 2. Ключ GitHub (СЕКРЕТНИЙ)

Через нього адмінка записує зміни на сайт. **Нікому його не надсилай і не вставляй у файли й чат.** Він вставляється тільки в Netlify.

1. Відкрий https://github.com/settings/personal-access-tokens/new (Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → **Generate new token**).
2. Заповни:
   - Token name: `Адмінка Тортенятка`;
   - Expiration: **1 рік** (за рік GitHub нагадає зробити новий);
   - Repository access: **Only select repositories** → `torteniatko`;
   - Permissions → Repository permissions → **Contents: Read and write**. Більше нічого не вмикай.
3. Натисни **Generate token** і скопіюй ключ (`github_pat_…`). GitHub покаже його лише раз.

## Крок 3. Вписати ключі в Netlify

1. Відкрий https://app.netlify.com → сайт **tortenyatko** → **Site configuration** → **Environment variables**.
2. Натисни **Add a variable** і додай по черзі:

| Key | Value | Секретне? |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Client ID з кроку 1 | ні |
| `ADMIN_EMAILS` | пошти, яким можна в адмінку, через кому, наприклад `mama@gmail.com,tato@gmail.com,hrystyna@gmail.com` | ні |
| `GITHUB_TOKEN` | ключ з кроку 2 | **так**: увімкни «Contains secret values» |

3. Напиши Claude «ключі додала». Він перезбере сервер, щоб той їх побачив, і перевірить вхід.

## Як користуватися

- Відкрий адмінку з телефону чи комп'ютера → «Увійти через Google».
- Вкладки: **Меню**, **Новини**, **Відгуки**. Змінила щось → кнопка **Зберегти зміни** внизу.
- **Новий відгук:** у Telegram під відгуком є посилання «Опублікувати на сайті». Натисни його → увійди → «Опублікувати на сайті» → «Зберегти зміни».
- **Instagram:** у застосунку відкрий допис чи рілс → ⋯ або «Поділитися» → «Копіювати посилання» → в адмінці «+ Додати допис чи рілс» і встав посилання.

## Безпека (для цікавих)

- Адмінку бачить кожен, хто знає адресу, але **зберегти** щось може лише пошта зі списку `ADMIN_EMAILS`. Сервер щоразу перевіряє вхід у самого Google.
- Ключ GitHub має доступ лише до одного репозиторію і лише до файлів, не до налаштувань.
- Кожна зміна з адмінки видна на GitHub як окремий коміт «Адмінка: оновлено меню (пошта)», тож будь-яку помилку можна відкотити.
- Сервер не пропускає дивних даних: від'ємних цін, знаків `<` і `>`, чужих посилань замість Instagram тощо.
