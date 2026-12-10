# تقرير التنفيذ: عضوية PRO واحدة ورحلة الاشتراك والدفع

**التاريخ:** 2026-12-10

**الحالة:** منفّذ ومختبر على **Staging** فقط. لم يُنشر شيء على Production، بانتظار موافقة المالك.

**الوثيقة المرجعية:** [`MAAKFIT_LAUNCH_MEMBERSHIP_STRATEGY.md`](MAAKFIT_LAUNCH_MEMBERSHIP_STRATEGY.md)

## 1. قاعدة البيانات

ملف واحد: `supabase/migrations/20261210120000_pro_only_subscriptions.sql`. طُبّق على Staging فقط.

| التغيير | ملاحظة |
|---|---|
| مدة شهر واحد مسموحة في الأسعار والعروض والأكواد | |
| العملة لكل سعر | ثلاثة أحرف (USD افتراضياً) |
| `membership_tiers`: `for_sale`، `visible`، `sale_terms`، `recommended_term`، `best_value_term`، `display_name` | PRO فقط معروضة، والموصى به 3 أشهر |
| صلاحيات PRO = صلاحيات VIP كاملة | تشمل `coach_chat` |
| عرض الترحيب المكتوب في الكود صار 4 عروض في `product_promotions` | `audience = new_signup_48h`، بنفس المبالغ تماماً (117 و199 و69 و119) |
| سعر BASIC الشهري (39) المكتوب في الكود صار سعراً منشوراً | بلا تغيير في المبلغ |
| `_subscription_quote` | تسعير موحّد على الخادم: السعر، ثم العرض، ثم الكود |
| `get_subscription_paywall` | كل محتوى واجهة الاشتراك في طلب واحد. القصص تُفلتر حسب الجنس |
| `create_payment_request` | يقبل كود الخصم، ويرفض العضويات غير المعروضة إلا لتجديد العضوية الحالية |
| `payments` | أعمدة: `promo_code_id`، `promo_code`، `discount_amount`، `promotion_id` |
| تسجيل استخدام الكود | Trigger يسجّل الاستخدام مرة واحدة عند التفعيل، لا عند إنشاء الطلب |
| `_payment_request_json` | يُرجع الخصم وتاريخي بداية العضوية ونهايتها، وحالة «عضوية منتهية» |
| `paywall_settings` و`paywall_success_stories` | القصة لا تظهر دون تأكيد الموافقة |
| bucket عام `paywall-stories` | الكتابة للأدمن فقط |
| `subscription_funnel_events` + `track_subscription_event` + `admin_subscription_funnel` | بدون بيانات شخصية أو مالية |
| دوال الأدمن | `admin_get_subscription_catalog`، `admin_save_tier_sale`، `admin_save_paywall_settings`، `admin_save_success_story`، `admin_delete_success_story` |
| `admin_save_base_price` و`admin_save_promotion` | تقبلان المدة الشهرية، والعملة، والجمهور |
| `admin_apply_membership_override` | يقبل شهراً واحداً (لمنح PRO مجاناً 30 يوماً لعملاء Beta) |
| قالب رسالة واتساب | بصياغة المالك، ويُطبَّق فقط إن لم يُعدَّل من قبل |

لم تُعدَّل عضويات أو مدفوعات أي عميل حالي.

## 2. الواجهات

| الملف | الدور |
|---|---|
| `src/components/platform/upgrade/ProPaywall.tsx` | واجهة الاشتراك المختصرة (Compact Paywall) |
| `src/components/platform/upgrade/MembershipUpgradeSheet.tsx` | Bottom Sheet، ويُفتح من كل نقاط الترقية الحالية |
| `src/routes/_platform/app/upgrade.tsx` | نفس واجهة الاشتراك كصفحة |
| `src/routes/_platform/app/subscribe.tsx` + `src/components/payments/SubscriptionCheckout.tsx` | إتمام الاشتراك، ثم الدفع، ثم حالة الطلب، ثم شاشة النجاح |
| `src/components/payments/SubscriptionActivatedWatcher.tsx` | يعرض شاشة النجاح مرة واحدة بعد موافقة الأدمن |
| `src/components/payments/PaymentRequestCard.tsx` | مُعاد استخدامه: بيانات البنك مع النسخ ورفع الإيصال وواتساب. زر الإرسال صار «تم التحويل — إرسال للتأكيد» |
| `src/components/admin/subscriptions/AdminSubscriptionPanels.tsx` | في «الأسعار والعروض»: العضويات المعروضة، ونشر سعر لأي مدة، ومحتوى الواجهة، وقصص النجاح، ومسار التحويل |
| `src/routes/admin/commercial.tsx` | المدة الشهرية في العروض والأكواد، وتسمية BASIC |
| `src/components/admin/ClientMembershipWorkspace.tsx` | منح شهر واحد لأي عضوية |
| `src/lib/payments/subscription-api.ts` | الواجهة البرمجية للعميل والأدمن، وتتبع المسار |
| `src/lib/platform/entitlements.ts` | الافتراضي: PRO لديه الدردشة |
| `PlatformShell.tsx` | إخفاء الشريط السفلي في صفحات الاشتراك، وتركيب المراقب |

## 3. الاختبارات

- `npm test` ناجحة، و`npm run build` ناجح.
- اختبار يدوي على Staging بمقاس 390×844 بحساب عميل مجاني:
  - ظهرت PRO وحدها، و3 أشهر محددة افتراضياً، و6 أشهر «أفضل قيمة» ($41.5 شهرياً مقابل $49).
  - المميزات الإضافية تُفتح وتُغلق.
  - قصص النجاح (بصور اختبار مؤقتة، حُذفت بعد الاختبار).
  - كود خصم 10%: $147 صار $132.30. والكود الخاطئ رُفضه الخادم (`invalid`)، ورسالته في الواجهة «الكود غير صحيح».
  - شاشة Checkout تعرض الخصم.
  - التحويل البنكي: البيانات، ثم رفع الإيصال، ثم «تم استلام طلبك».
  - موافقة الأدمن: PRO نشطة حتى 2027-03-10، والدردشة مع الكوتش مفعّلة، والكود سُجّل مرة واحدة.
  - شاشة النجاح ظهرت مرة واحدة، بلا تكرار.
  - واتساب: الرسالة مطابقة لنموذج المالك.
  - مسار التحويل في الأدمن، ومنح PRO شهراً واحداً (اختُبر داخل معاملة ثم أُلغي).
- **التنظيف:** حُذفت كل بيانات الاختبار (الطلبات والإيصالات والقصص والكود والأحداث)، وأُعيد الحساب إلى FREE.
- **لقطات الشاشة:** `docs/screenshots/pro-subscription/` (12 شاشة).

## 4. نواقص وقرارات تنتظر المالك

1. **سعر PRO الشهري غير موجود:** لا تظهر مدة الشهر حتى يُنشر سعره من الأدمن («إضافة أو تحديث سعر مدة»). نسبة التوفير مقارنة بالشهري تظهر تلقائياً بعد ذلك.
2. **عرض الترحيب 48 ساعة ما زال فعالاً** (117 و199 لـ PRO) كما كان. يمكن إيقافه أو تعديله من «العروض المؤقتة».
3. **قصص النجاح فارغة:** القسم لا يظهر حتى تُضاف قصة حقيقية بموافقة صاحبها.
4. **Production:** `accepting_payments = false`. الواجهة تعرض «تواصل معنا للاشتراك» حتى يُفعَّل الدفع وتُضاف بيانات بنك حقيقية.
5. **«طلب معلومات إضافية»:** يتم حالياً بالرفض مع ذكر السبب (يصل للعميل إشعار)، ولا توجد حالة منفصلة.
6. **Private Beta:** المنح يدوي من صفحة العميل، ولا يوجد عدّاد تلقائي لأول 50 عميلاً.
7. **صفحة `/pricing` التسويقية والـ Quiz:** لم تُلمس لأنها مناطق محمية. صفحة الأسعار العامة ما زالت تعرض الباقات القديمة.
8. **لم يُحذف شيء من المكونات القديمة** (`AppUpgradePage` و`PlanActivateBlock`). لم تعد مستخدمة في التطبيق، وتُحذف لاحقاً بعد الاعتماد.
