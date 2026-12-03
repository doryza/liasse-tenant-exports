function text(value) {
  return String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
}
function fold(line) {
  const lines = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const n = ch.codePointAt(0);
    const size = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
    if (bytes + size > 75) {
      lines.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  lines.push(current);
  return lines.join('\r\n');
}
function stamp(value) {
  return new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
}
module.exports = function calendar(f,lang) {
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Signal Ridge//Screenings//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+text(f.uid),'DTSTAMP:'+stamp(f.updated_at),'DTSTART:'+stamp(f.start),'DTEND:'+stamp(f.end),'SUMMARY;LANGUAGE='+lang+'-CA:'+text(f.name),'DESCRIPTION;LANGUAGE='+lang+'-CA:'+text(f.text),'END:VEVENT','END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
};