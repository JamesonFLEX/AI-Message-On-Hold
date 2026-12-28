// Numbers that look like US numbers but bill at international or premium rates.
const COSTLY = new Set('242 246 264 268 284 345 441 473 649 658 664 721 758 767 784 809 829 849 868 869 876 900'.split(' '));
export const dialable = n => /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(n || '') && !COSTLY.has(n.slice(2, 5)) && n.slice(5, 8) !== '976';
// "Flyers" with store number 69 reads as "Flyers store 69" on every screen, call and spreadsheet.
export const storeLabel = t => { const n = t.store_number; return !n || t.name.toLowerCase().replace(/#/g, '').endsWith(' ' + n.toLowerCase()) ? t.name : `${t.name} store ${n}`; };
