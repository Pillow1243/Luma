import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ScrollText, ShieldCheck } from "lucide-react";
import { Aurora } from "../components/Aurora";
import { LumaMark } from "../components/LumaMark";
import { useI18n } from "../lib/i18n";

type Section = { heading: string; body: string[] };

const PRIVACY: { en: Section[]; fa: Section[] } = {
  en: [
    {
      heading: "What we store",
      body: [
        "Your email address and a password hash, handled by Supabase Auth. Luma never sees your password.",
        "Your display name, optional username, bio and avatar.",
        "The messages, reactions, polls, files and voice notes you send, plus membership, read-state and typing timestamps needed to deliver them.",
        "Technical data required to operate the service: a hashed IP for session records, device/user-agent strings, and Web Push endpoints if you enable notifications.",
      ],
    },
    {
      heading: "What we do not do",
      body: [
        "No advertising, no third-party analytics, no cross-site trackers, no selling of data.",
        "Message text is not used to train models.",
        "Encrypted (secret-mode) message bodies are stored only as ciphertext; the keys never leave the devices.",
      ],
    },
    {
      heading: "Processors",
      body: [
        "Supabase hosts the database, authentication, storage and realtime transport.",
        "Vercel serves the web application. Optional GIPHY search and TURN relays only receive the request needed to perform that feature.",
      ],
    },
    {
      heading: "Retention and your controls",
      body: [
        "Deleting a message removes it for you immediately; “delete for everyone” replaces the body for all members.",
        "Disappearing messages are removed by a scheduled job once their TTL passes.",
        "You can export nothing automatically yet; you can delete your account in the app (Profile → Delete account), which removes your profile, keys, and single-member chats.",
        "Signing out erases cached chats, drafts and the outbox from this device. Secret-chat keys are only removed if you explicitly tick the wipe checkbox.",
      ],
    },
    {
      heading: "Honest limitations",
      body: [
        "Secret mode is experimental and has not been independently audited.",
        "The server can see who talks to whom, when, and how large each attachment is — even in secret mode.",
        "Losing your browser storage deletes your secret-chat identity; there is no key backup yet.",
      ],
    },
    {
      heading: "Contact",
      body: [
        "Questions or data requests: open an issue at github.com/Pillow1243/Luma, or use the report action inside the app.",
      ],
    },
  ],
  fa: [
    {
      heading: "چه چیزی ذخیره می‌کنیم",
      body: [
        "ایمیل شما و هش رمز عبور، که Supabase Auth مدیریت می‌کند. لوما هرگز رمز عبور شما را نمی‌بیند.",
        "نام نمایشی، نام کاربری اختیاری، بیوگرافی و آواتار.",
        "پیام‌ها، واکنش‌ها، نظرسنجی‌ها، فایل‌ها و پیام‌های صوتی که می‌فرستید، به‌همراه عضویت، وضعیت خوانده‌شدن و زمان تایپ که برای تحویل پیام لازم است.",
        "داده‌های فنی لازم برای سرویس: هش IP در سوابق نشست، رشتهٔ دستگاه/مرورگر و endpoint اعلان‌های پوش در صورت فعال‌سازی.",
      ],
    },
    {
      heading: "چه کاری نمی‌کنیم",
      body: [
        "بدون تبلیغات، بدون تحلیل‌گر شخص ثالث، بدون ردیاب بین‌سایتی و بدون فروش داده.",
        "متن پیام‌ها برای آموزش مدل استفاده نمی‌شود.",
        "بدنهٔ پیام‌های حالت مخفی فقط به‌صورت رمزشده ذخیره می‌شود و کلیدها از دستگاه خارج نمی‌شوند.",
      ],
    },
    {
      heading: "سرویس‌دهندگان",
      body: [
        "Supabase میزبان پایگاه داده، احراز هویت، فایل‌ها و انتقال بلادرنگ است.",
        "Vercel اپلیکیشن وب را سرو می‌کند. جستجوی GIPHY و رله‌های TURN (در صورت فعال بودن) فقط درخواست لازم برای همان قابلیت را می‌گیرند.",
      ],
    },
    {
      heading: "نگهداری و کنترل‌های شما",
      body: [
        "«حذف برای من» پیام را فوراً از دید شما برمی‌دارد؛ «حذف برای همه» متن را برای همهٔ اعضا جایگزین می‌کند.",
        "پیام‌های ناپدیدشونده پس از پایان مهلت با یک کار زمان‌بندی‌شده حذف می‌شوند.",
        "خروجی گرفتن خودکار از داده‌ها هنوز وجود ندارد؛ می‌توانید از درون برنامه حساب خود را حذف کنید (پروفایل ← حذف حساب) که پروفایل، کلیدها و گفتگوهای تک‌نفره را پاک می‌کند.",
        "خروج از حساب، گفتگوهای ذخیره‌شده، پیش‌نویس‌ها و صف ارسال را از این دستگاه پاک می‌کند. کلیدهای گفتگوی مخفی فقط با تیک صریح «پاک‌سازی» حذف می‌شوند.",
      ],
    },
    {
      heading: "محدودیت‌های صادقانه",
      body: [
        "حالت مخفی آزمایشی است و هنوز بازبینی مستقل رمزنگاری نشده است.",
        "سرور می‌تواند ببیند چه کسی با چه کسی صحبت می‌کند، چه زمانی و اندازهٔ هر پیوست چقدر است — حتی در حالت مخفی.",
        "پاک‌شدن حافظهٔ مرورگر، هویت گفتگوی مخفی شما را حذف می‌کند؛ پشتیبان‌گیری از کلید هنوز وجود ندارد.",
      ],
    },
    {
      heading: "تماس",
      body: [
        "برای پرسش یا درخواست داده: در github.com/Pillow1243/Luma یک issue باز کنید یا از دکمهٔ «گزارش» در برنامه استفاده کنید.",
      ],
    },
  ],
};

const TERMS: { en: Section[]; fa: Section[] } = {
  en: [
    {
      heading: "Using Luma",
      body: [
        "You need an account to send messages. You are responsible for the content you send and for keeping your credentials safe.",
        "Do not use Luma to harass people, to distribute illegal content, or to attempt to break other users’ accounts.",
        "Blocking and reporting exist so you can protect yourself; misuse of them is also a violation.",
      ],
    },
    {
      heading: "Your content",
      body: [
        "You keep ownership of what you send. You grant Luma the minimum licence needed to store and deliver it to the members of your conversations.",
        "Account deletion is irreversible. Encrypted history cannot be recovered by anyone, including us.",
      ],
    },
    {
      heading: "Availability",
      body: [
        "Luma runs on free-tier infrastructure and is offered as-is, without an uptime guarantee.",
        "Secret mode, calls and notifications are labelled experimental where that is true. Do not rely on them for safety-critical communication.",
      ],
    },
  ],
  fa: [
    {
      heading: "استفاده از لوما",
      body: [
        "برای ارسال پیام به حساب کاربری نیاز دارید. مسئولیت محتوای ارسالی و نگهداری امن اطلاعات ورود با شماست.",
        "استفاده از لوما برای آزار دیگران، انتشار محتوای غیرقانونی یا تلاش برای نفوذ به حساب دیگران ممنوع است.",
        "«مسدودسازی» و «گزارش» برای محافظت از شماست؛ سوءاستفاده از آن‌ها نیز نقض شرایط است.",
      ],
    },
    {
      heading: "محتوای شما",
      body: [
        "مالکیت آنچه می‌فرستید با شماست. لوما فقط حداقل مجوز لازم برای ذخیره و تحویل آن به اعضای گفتگو را دارد.",
        "حذف حساب بازگشت‌پذیر نیست. تاریخچهٔ رمزنگاری‌شده توسط هیچ‌کس، از جمله ما، قابل بازیابی نیست.",
      ],
    },
    {
      heading: "دسترس‌پذیری",
      body: [
        "لوما روی زیرساخت رایگان اجرا می‌شود و «همان‌گونه که هست» و بدون تضمین آپ‌تایم ارائه می‌شود.",
        "حالت مخفی، تماس‌ها و اعلان‌ها هرجا که واقعاً آزمایشی هستند همین‌طور برچسب خورده‌اند. برای ارتباط حیاتی به آن‌ها تکیه نکنید.",
      ],
    },
  ],
};

export default function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const navigate = useNavigate();
  const { lang } = useI18n();
  const sections = (kind === "privacy" ? PRIVACY : TERMS)[lang];
  const title = kind === "privacy"
    ? lang === "fa" ? "سیاست حریم خصوصی" : "Privacy policy"
    : lang === "fa" ? "شرایط استفاده" : "Terms of use";

  return (
    <div className="relative min-h-full w-full overflow-y-auto">
      <Aurora />
      <header className="safe-top relative z-10 flex items-center gap-2 border-b border-white/[0.07] px-3 py-2.5">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
          className="btn-icon h-10 w-10"
          aria-label={lang === "fa" ? "بازگشت" : "Back"}
        >
          <ArrowLeft className="h-[18px] w-[18px] rtl:rotate-180" />
        </button>
        <h1 className="flex items-center gap-2 text-[15px] font-semibold text-white">
          {kind === "privacy" ? <ShieldCheck className="h-4 w-4 text-luma-300" /> : <ScrollText className="h-4 w-4 text-luma-300" />}
          {title}
        </h1>
      </header>

      <main id="luma-main" tabIndex={-1} className="relative z-10 mx-auto w-full max-w-2xl px-4 py-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <LumaMark size={22} />
            <span>{lang === "fa" ? "آخرین به‌روزرسانی: دسامبر ۲۰۲۶" : "Last updated: December 2026"}</span>
          </div>
          {sections.map((section) => (
            <section key={section.heading} className="glass-panel rounded-2xl p-4">
              <h2 className="text-[14px] font-semibold text-white">{section.heading}</h2>
              <ul className="mt-2 space-y-1.5">
                {section.body.map((line) => (
                  <li key={line} className="text-[13px] leading-relaxed text-slate-300">
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </motion.div>
      </main>
    </div>
  );
}
