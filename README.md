# AI Radar — رادار هوش مصنوعی

وب‌سایت خبری واکنش‌گرا برای نمایش و مدیریت محلی محتوای آزمایشی درباره هوش مصنوعی. این پروژه با HTML5، CSS3 و JavaScript ماژولار (ES6) نوشته شده و برای اجرا به کتابخانه یا build step نیاز ندارد.

> **مهم:** هر ۲۰ خبر موجود در `data/news.json` محتوای آزمایشی هستند. نام منبع و پیوند `example.com` نیز نمایشی است؛ هیچ‌کدام را به‌عنوان گزارش واقعی یا منبع تأییدشده نقل نکنید.

## راه‌اندازی

فایل‌ها را از یک وب‌سرور محلی باز کنید تا مرورگر بتواند `data/news.json` را با `fetch` بخواند. برای نمونه:

```bash
python3 -m http.server 8000
```

سپس به `http://localhost:8000` بروید. اجرای مستقیم فایل HTML با `file://` ممکن است به‌دلیل محدودیت مرورگر در بارگیری JSON کار نکند. فونت Vazirmatn به‌صورت محلی در `assets/fonts/` قرار دارد و برای نمایش آن اتصال اینترنت لازم نیست.

## صفحات و امکانات

- `index.html`: معرفی، خبرهای ویژه، پیش‌نمایش هشت خبر تازه، موضوعات و خبرهای پربازدید.
- `news.html`: فهرست کامل خبرها با جست‌وجو، فیلتر دسته‌بندی، مرتب‌سازی و صفحه‌بندی هشت‌تایی.
- `article.html`: جزئیات خبر، خلاصه، متن، منبع نمونه، افزودن/حذف علاقه‌مندی و خبرهای هم‌دسته. شناسه خبر از پارامتر `id` در نشانی خوانده می‌شود.
- `favorites.html`: خبرهای ذخیره‌شده و امکان حذف هر خبر؛ حالت خالی هم دارد.
- `admin.html`: افزودن، ویرایش، حذف، تعیین خبر ویژه و بازگرداندن داده‌های نمونه.
- `login.html` و `register.html`: صفحه‌های جداگانهٔ ورود و عضویت نمایشی، بدون ایجاد حساب واقعی یا ذخیره اطلاعات.
- منوی اصلی واکنش‌گرا، تم روشن/تاریک با اعمال پیش از نمایش صفحه، فرم‌های نمایشی ورود و عضویت، پیام‌های موفقیت/خطا و حالت‌های خالی.

## ساختار فایل‌ها

```text
index.html, news.html, article.html, favorites.html    صفحه‌های سایت
admin.html                                              پنل مدیریت
login.html, register.html                             صفحه‌های ورود و عضویت نمایشی
css/style.css                                          رنگ، اجزا و سبک پایه
css/responsive.css                                     واکنش‌گرایی صفحه‌های عمومی
css/admin.css                                          سبک‌های اختصاصی پنل
js/app.js                                              راه‌اندازی، رندر و رفتار مشترک
js/news.js                                             دسته‌ها، بارگیری و توابع خبر
js/search.js                                           ترکیب جست‌وجو، فیلتر و صفحه‌بندی فهرست خبرها
js/favorites.js                                        تغییر فهرست علاقه‌مندی‌ها
js/storage.js                                          خواندن/نوشتن LocalStorage با مدیریت خطا
js/admin.js                                            فرم و عملیات مدیریت خبر
js/auth.js                                             اعتبارسنجی فرم‌های جداگانه ورود/عضویت
data/news.json                                         بیست خبر آزمایشی
assets/images/                                         عکس‌های خبری محلی و تصویر جایگزین
assets/icons/radar.svg, sun.svg, moon.svg              نشان سایت و آیکون‌های محلی تم
assets/fonts/Vazirmatn-Variable.woff2                  فونت محلی Vazirmatn
assets/fonts/OFL.txt                                  مجوز فونت Vazirmatn
tests/news.test.html                                   آزمون‌های مرورگری منطق خبر
```

## تصاویر و مجوزها

عکس‌ها برای خبرهای آموزشی در `data/news.json` به فایل‌های محلی اشاره می‌کنند؛ هنگام اجرای سایت هیچ سرویسی برای دریافت تصویر فراخوانی نمی‌شود. پنج تصویر محلی از Wikimedia Commons تهیه شده‌اند:

- `ai-exhibition.jpg` — Sergei Magel / Heinz Nixdorf MuseumsForum، [صفحه تصویر](https://commons.wikimedia.org/wiki/File:Artificial_Intelligence_(AI)_and_Robotics_exhibition_at_the_Heinz_Nixdorf_MuseumsForum.jpg)، مجوز [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `robot-delivery.jpg` — Lizzythetech، [صفحه تصویر](https://commons.wikimedia.org/wiki/File:Dax_Delivery_Robot_with_Groceries.jpg)، مجوز [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `robot-arm.jpg` — Liliya Nechaeva / RTU MIREA Photo Studio، [صفحه تصویر](https://commons.wikimedia.org/wiki/File:MIREA_Laboratory_Industry_4.0._Digital_robotic_manufacturing_5.jpg)، مجوز [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `robot-engineer.jpg` — Nicholas-halodi، [صفحه تصویر](https://commons.wikimedia.org/wiki/File:Halodi_Robotics%27_Perception_Engineer_With_a_Humanoid_Collaborative_Robot.jpg)، مجوز [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `circuit-board.jpg` — ComputerUserUser، [صفحه تصویر](https://commons.wikimedia.org/wiki/File:Caviar_2340_Hard_Drive_Circuit_Board_Side_1.jpg)، مجوز [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

جزئیات انتساب و مجوز برای بازاستفاده مطابق صفحه اصلی هر عکس بررسی شود.

## توضیح کوتاه JavaScript

- `news.js` آرایه دسته‌بندی‌ها، بارگیری JSON، اعتبارسنجی رکوردها و توابع جست‌وجو، فیلتر، مرتب‌سازی و صفحه‌بندی را فراهم می‌کند.
- `search.js` جست‌وجو، فیلتر، مرتب‌سازی و صفحه‌بندی را برای صفحه‌های فهرست آماده می‌کند.
- `storage.js` وضعیت خبرهای مدیریت‌شده، علاقه‌مندی‌ها و تم را در LocalStorage نگه می‌دارد. پنل فقط به همان مرورگر و دستگاه محدود است و احراز هویت ندارد.
- `app.js` با ساخت DOM از طریق `textContent` و `createElement`، صفحه‌ها و اجزای مشترک را نمایش می‌دهد.
- `admin.js` ورودی‌های خبر را اعتبارسنجی می‌کند و تغییرات را در مرورگر ذخیره می‌کند.
- `auth.js` فرم‌های جداگانه ورود و عضویت را اعتبارسنجی می‌کند؛ این نسخه به احراز هویت واقعی وصل نیست و گذرواژه‌ها را ذخیره نمی‌کند.
- فونت Vazirmatn به‌شکل فایل WOFF2 متغیر و با مجوز SIL OFL در پروژه قرار گرفته است؛ اندازه متن‌ها برای خوانایی بهتر تنظیم شده و سوییچ تم با آیکون خورشید/ماه حرکت می‌کند.

## اجرای آزمون دستی

پس از اجرای وب‌سرور، `tests/news.test.html` را باز کنید. پنج آزمون کوچک برای جست‌وجو در عنوان/خلاصه/متن، فیلتر دسته، مرتب‌سازی، صفحه‌بندی و اعتبارسنجی داده در همان مرورگر اجرا می‌شوند. همچنین در سایت، افزودن خبر به علاقه‌مندی، تغییر تم، افزودن/ویرایش/حذف خبر و بازگرداندن نمونه‌ها را بررسی کنید.

## گزارش محدودیت‌ها

- خبرنامه نمایشی است و اطلاعات ایمیل را ارسال یا ذخیره نمی‌کند.
- پنل مدیریت سمت کاربر است؛ LocalStorage پایگاه داده یا احراز هویت امن نیست و داده‌ها با پاک‌کردن ذخیره مرورگر از بین می‌روند.
- فرم‌های ورود و عضویت رابط نمایشی هستند و به سامانه حساب کاربری یا سرویس سرور متصل نیستند.
- لینک منابع، دامنه رزروشده `example.com` است و برای نمایش قالب پیوند استفاده می‌شود، نه استناد خبری.
- بارگیری داده نیازمند وب‌سرور محلی است؛ فونت و عکس‌ها از فایل‌های محلی بارگیری می‌شوند.
# Radar
