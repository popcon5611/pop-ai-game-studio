export interface FriendlyThaiError {
  titleTh: string;
  causeTh: string;
  fixStepsTh: string[];
}

export function formatFriendlyThaiError(rawError: unknown): FriendlyThaiError {
  const raw =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ';
  const lower = raw.toLowerCase();

  if (lower.includes('409') || lower.includes('referenced') || lower.includes('ถูกใช้งานอยู่')) {
    return {
      titleTh: 'ไม่สามารถลบไฟล์นี้ได้ เพราะยังมีฉากใช้งานอยู่',
      causeTh: raw,
      fixStepsTh: [
        'เปิดหน้า Game Editor แล้วลบหรือเปลี่ยนไฟล์ของวัตถุที่ใช้ Asset นี้ออกก่อน',
        'บันทึกโปรเจกต์ (Ctrl+S) แล้วค่อยกลับมาลบไฟล์นี้อีกครั้ง',
      ],
    };
  }

  if (lower.includes('schema') || lower.includes('zod') || lower.includes('validation')) {
    return {
      titleTh: 'ข้อมูลบางช่องไม่ถูกต้องตามรูปแบบของโปรเจกต์',
      causeTh: raw,
      fixStepsTh: [
        'ตรวจสอบช่องตัวเลข (เช่น ราคา, จำนวน, พลังชีวิต) ว่าไม่ได้ติดลบหรือเว้นว่าง',
        'หากนำเข้าไฟล์ JSON ให้ตรวจว่าโครงสร้างตรงตามตัวอย่าง',
      ],
    };
  }

  if (lower.includes('dependency') || lower.includes('depend') || lower.includes('พึ่งพา')) {
    return {
      titleTh: 'มีโมดูลอื่นกำลังใช้งานระบบนี้อยู่',
      causeTh: raw,
      fixStepsTh: [
        'ปิดการใช้งานโมดูลที่ต้องพึ่งพาระบบนี้ก่อน (ดูรายชื่อโมดูลที่แจ้งเตือน)',
        'จากนั้นจึงกดปิดหรือถอนการติดตั้งโมดูลหลักนี้',
      ],
    };
  }

  if (lower.includes('currency') || lower.includes('gold') || lower.includes('เงิน') || lower.includes('เหรียญไม่พอ')) {
    return {
      titleTh: 'เหรียญหรือเงินในเกมไม่เพียงพอ',
      causeTh: raw,
      fixStepsTh: [
        'เก็บเหรียญในฉากหรือทำภารกิจเพิ่มก่อนซื้อไอเท็ม',
        'หรือปรับราคาสินค้าให้ถูกลงในแท็บ Data Tables',
      ],
    };
  }

  if (lower.includes('json') || lower.includes('corrupt') || lower.includes('parse') || lower.includes('เซฟ')) {
    return {
      titleTh: 'ไฟล์ข้อมูลหรือไฟล์เซฟไม่สมบูรณ์',
      causeTh: raw,
      fixStepsTh: [
        'ตรวจสอบว่าไฟล์ JSON ไม่มีเครื่องหมายขาดหรือเกิน',
        'หากเป็นไฟล์เซฟเกม สามารถกด "เริ่มใหม่" หรือกู้คืนจาก Backup ใน Settings ได้',
      ],
    };
  }

  if (lower.includes('fetch') || lower.includes('network') || lower.includes('econnrefused')) {
    return {
      titleTh: 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ในเครื่อง (Local Backend)',
      causeTh: raw,
      fixStepsTh: [
        'ตรวจสอบว่าหน้าต่าง POP AI GAME STUDIO ยังเปิดทำงานอยู่',
        'ลองรัน START_STUDIO.bat ใหม่อีกครั้ง (ใช้งานแบบออฟไลน์ได้ 100%)',
      ],
    };
  }

  return {
    titleTh: 'พบข้อขัดข้องชั่วคราว',
    causeTh: raw,
    fixStepsTh: [
      'ลองตรวจสอบค่าที่กรอกล่าสุดหรือกดบันทึกโปรเจกต์อีกครั้ง',
      'หากยังพบปัญหา สามารถกด "? ช่วยเหลือ" เพื่อดูคู่มือภาษาไทย',
    ],
  };
}
