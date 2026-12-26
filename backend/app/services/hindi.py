from datetime import datetime
from typing import Optional

SERVICE_HINDI = {
    "rotavator": "ट्रैक्टर + रोटावेटर",
    "seed_drill": "सीड ड्रिल (बुवाई)",
    "harvester": "कंबाइन हार्वेस्टर (कटाई)",
    "straw_reaper": "स्ट्रॉ रीपर (भूसा मशीन)",
}


def booking_confirmation_hindi(
    farmer_name: str,
    booking_code: str,
    village_name: str,
    field_label: str,
    area_acres: float,
    service_type: str,
    rate_amount: float,
    rate_unit: str,
    queue_rank: Optional[int] = None,
    machine_code: Optional[str] = None,
    operator_name: Optional[str] = None,
    start_time: Optional[datetime] = None,
    discount_pct: float = 0.0,
) -> str:
    svc = SERVICE_HINDI.get(service_type, service_type)
    unit_hi = "घंटा" if rate_unit == "hour" else "एकड़"
    disc_line = f" (समूह छूट {discount_pct:.0f}%)" if discount_pct > 0 else ""

    if start_time and machine_code and operator_name:
        dt_str = start_time.strftime("%d/%m/%Y %I:%M %p")
        return (
            f"नमस्ते {farmer_name} जी! धरती एग्री रेंटल्स में आपकी बुकिंग ({booking_code}) पक्की हो गई है।\n"
            f"सेवा: {svc} | गाँव: {village_name}\n"
            f"खेत: {field_label} ({area_acres:.2f} एकड़)\n"
            f"मशीन: {machine_code} | ऑपरेटर: {operator_name}\n"
            f"समय: {dt_str}\n"
            f"दर: ₹{rate_amount:.0f}/{unit_hi}{disc_line} (GST मुक्त - 0%)\n"
            f"कतार क्रम: #{queue_rank or 1} (स्वचालित प्राथमिकता प्रणाली)"
        )
    else:
        return (
            f"नमस्ते {farmer_name} जी! धरती एग्री रेंटल्स में आपका अनुरोध ({booking_code}) दर्ज कर लिया गया है।\n"
            f"सेवा: {svc} | गाँव: {village_name} | खेत: {field_label} ({area_acres:.2f} एकड़)\n"
            f"दर: ₹{rate_amount:.0f}/{unit_hi}{disc_line} (GST मुक्त - 0%)\n"
            f"स्थिति: निष्पक्ष प्रतीक्षा सूची में (क्रम #{queue_rank or '-'}). स्लॉट मिलते ही तुरंत सूचना दी जाएगी।"
        )


def breakdown_alert_hindi(
    farmer_name: str,
    booking_code: str,
    machine_code: str,
    issue_title: str,
) -> str:
    return (
        f"महत्वपूर्ण सूचना {farmer_name} जी: बुकिंग {booking_code} की मशीन {machine_code} में खराबी "
        f"({issue_title}) आ गई है। मैकेनिक को तुरंत भेज दिया गया है। "
        f"आपकी बुकिंग को अब प्राथमिकता सूची में सबसे ऊपर (Tier 0 - Emergency) कर दिया गया है और "
        f"दूसरी मशीन से नया समय शीघ्र भेजा जा रहा है। असुविधा के लिए खेद है - धरती एग्री रेंटल्स।"
    )


def overdue_tool_hindi(
    farmer_name: str,
    tool_name: str,
    tool_code: str,
    late_days: int,
    late_fee: float,
) -> str:
    return (
        f"स्मरण पत्र {farmer_name} जी: आपका किराए का उपकरण {tool_name} ({tool_code}) "
        f"{late_days} दिन से देरी से है। अतिरिक्त विलंब शुल्क: ₹{late_fee:.0f} (₹300/दिन)। "
        f"कृपया उपकरण शीघ्र लौटाएं ताकि आपका ₹1,000 जमा (deposit) सुरक्षित वापस हो सके। - धरती एग्री रेंटल्स।"
    )


def payment_reminder_hindi(
    farmer_name: str,
    invoice_number: str,
    due_amount: float,
    village_name: str,
) -> str:
    return (
        f"नमस्ते {farmer_name} जी ({village_name}): धरती एग्री रेंटल्स का बिल {invoice_number} "
        f"में ₹{due_amount:,.0f} शेष हैं (0% GST कृषि सेवा)। कृपया नकद या UPI से भुगतान करें "
        f"या मंडी बिक्री तिथि बताएं। धन्यवाद!"
    )
