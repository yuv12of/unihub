import { resetWidgetKey } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CopyField, SaveButton } from "@/components/FormBits";
import { widgetLoaderSource } from "@/lib/widgetScript";

const step = "rounded bg-bg px-1.5 py-0.5 font-medium";

/** Parameter, what it shows, and the sizes it comes in. */
const PARAMS: { name: string; shows: string; sizes: string }[] = [
  { name: "next", shows: "מה עכשיו ומה הבא, עם ספירה לאחור. זו ברירת המחדל, גם כשהשדה ריק.", sizes: "קטן, בינוני, גדול, מסך נעילה (מלבן ושורה)" },
  { name: "today", shows: "היום לפי סדר השעות.", sizes: "בינוני, גדול" },
  { name: "deadlines", shows: "ההגשות הקרובות עם ימים שנותרו ומשקל, והבחינות הקרובות.", sizes: "קטן, בינוני, גדול" },
  { name: "week", shows: "שעות שנלמדו מול היעד השבועי, ורצף. בבינוני גם שבעה עמודי ימים.", sizes: "קטן, בינוני, גדול, מסך נעילה (עיגול)" },
  { name: "actions", shows: "רישום לימוד, הוספה מהירה, טיימר ריכוז וכרטיסים לחזרה.", sizes: "בינוני (בקטן: טיימר הריכוז בלבד)" },
  { name: "board", shows: "היום, ההגשות, השבוע והקריאה של השבוע, יחד על מסך אחד.", sizes: "ענק, באייפד בלבד" },
];

/** Settings → calendars tab: the private widget key and the Scriptable loader to paste. */
export function WidgetSetup({ origin, widgetKey }: { origin: string; widgetKey: string | null }) {
  return (
    <section id="widgets" className="panel scroll-mt-24 p-5 sm:p-6" aria-labelledby="widgets-title">
      <h2 id="widgets-title" className="section-title">
        וידג&apos;טים לאייפון ולאייפד
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        מה עכשיו, מה מוגש ואיפה אתם בשבוע, במסך הבית ובמסך הנעילה. הווידג&apos;טים נבנים באפליקציית <b dir="ltr">Scriptable</b> (חינמית), מסקריפט קצר
        שמחזיק מפתח פרטי שרק קורא את התוכנית.
      </p>
      {widgetKey ? (
        <div className="mt-4 space-y-5">
          <CopyField value={widgetLoaderSource(origin, widgetKey)} multiline />
          <ol className="list-decimal space-y-1.5 ps-5 text-sm leading-relaxed">
            <li>
              התקינו את <b dir="ltr">Scriptable</b> מה־App Store.
            </li>
            <li>
              באפליקציה לחצו <span className={step}>+</span> לסקריפט חדש, קראו לו <b dir="ltr">Unihub</b> והדביקו את הקוד שהעתקתם.
            </li>
            <li>
              מסך הבית: לחיצה ארוכה על רקע ← <span className={step}>+</span> ← <b dir="ltr">Scriptable</b> ← בחרו גודל ← <b>הוספת וידג&apos;ט</b>.
            </li>
            <li>
              לחיצה על הווידג&apos;ט ← <b>עריכת וידג&apos;ט</b>: ב־<b dir="ltr">Script</b> בחרו <b dir="ltr">Unihub</b>, וב־<b dir="ltr">Parameter</b> אחד מהשמות שבטבלה.
            </li>
            <li>
              מסך נעילה: לחיצה ארוכה על המסך ← <b>התאמה אישית</b> ← בחרו אזור ← <b dir="ltr">Scriptable</b>, ואז הגדרה כמו בשלב הקודם.
            </li>
          </ol>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b border-rule text-ink-soft">
                  <th scope="col" className="py-2 pe-4 text-start font-medium">
                    Parameter
                  </th>
                  <th scope="col" className="py-2 pe-4 text-start font-medium">
                    מה מוצג
                  </th>
                  <th scope="col" className="py-2 text-start font-medium">
                    גדלים
                  </th>
                </tr>
              </thead>
              <tbody>
                {PARAMS.map((p) => (
                  <tr key={p.name} className="border-b border-rule align-top last:border-0">
                    <td className="py-2 pe-4">
                      <span dir="ltr" className={`${step} font-mono`}>
                        {p.name}
                      </span>
                    </td>
                    <td className="py-2 pe-4">{p.shows}</td>
                    <td className="py-2">{p.sizes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="list-disc space-y-1 ps-5 text-xs leading-relaxed text-ink-soft">
            <li>
              <b dir="ltr">today</b> בגודל קטן מציג את <b dir="ltr">next</b>.
            </li>
            <li>
              <b dir="ltr">board</b> בכל גודל חוץ מהענק של האייפד מציג את <b dir="ltr">today</b>.
            </li>
            <li>
              המלבן והשורה שבמסך הנעילה מציגים תמיד את <b dir="ltr">next</b>.
            </li>
            <li>
              העיגול שבמסך הנעילה מציג תמיד את טבעת השבוע, בלי קשר ל־<b dir="ltr">Parameter</b>.
            </li>
            <li>בשאר המקרים, גודל שאין לווידג&apos;ט מציג את הגודל הקרוב אליו. הרצת הסקריפט בתוך Scriptable מציגה תצוגה מקדימה.</li>
            <li>
              אם השורות נראות הפוכות (הטקסט נדבק לצד הלא נכון), הוסיפו את המילה <b dir="ltr">flip</b> ל־<b dir="ltr">Parameter</b>, למשל{" "}
              <b dir="ltr">today flip</b>.
            </li>
            <li>לחיצה על וידג&apos;ט פותחת את Unihub ב־Safari, ושם מתחברים פעם אחת. האפליקציה שבמסך הבית שומרת התחברות נפרדת.</li>
            <li>
              מי שמחזיק בסקריפט יכול לקרוא את כל נתוני התוכנית בחשבון: קורסים, הגשות וציונים, אירועים ביומן, שגרות והיסטוריית לימוד
              (קריאה בלבד, בלי לשנות). אל תשתפו אותו. &quot;מפתח חדש&quot; מפסיק את הסקריפט הישן.
            </li>
            <li>
              הסקריפט מוריד מאתר Unihub הזה קוד ומריץ אותו בתוך Scriptable, ולכן הדביקו רק סקריפט שהעתקתם מההגדרות של Unihub שלכם.
            </li>
            <li>iOS מחליטה מתי לרענן וידג&apos;טים, בדרך כלל כל 15 עד 30 דקות.</li>
            <li>שיפורים בווידג&apos;טים מגיעים לבד: הסקריפט מוריד מ־Unihub את הקוד העדכני.</li>
          </ul>
          <ActionForm action={resetWidgetKey}>
            <button className="text-sm text-ink-soft underline underline-offset-4 decoration-rule hover:text-ink">
              מפתח חדש (הישן יפסיק לעבוד)
            </button>
          </ActionForm>
        </div>
      ) : (
        <ActionForm action={resetWidgetKey} className="mt-4">
          <SaveButton done="המפתח מוכן">יצירת מפתח לווידג&apos;טים</SaveButton>
        </ActionForm>
      )}
    </section>
  );
}
