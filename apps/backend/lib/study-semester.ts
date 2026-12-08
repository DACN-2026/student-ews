/** A curriculum semester number as study year and term: 6 is "Năm 3 - HK2". */
export function studySemesterLabel(semesterNo: number): string {
  return `Năm ${Math.ceil(semesterNo / 2)} - HK${semesterNo % 2 === 1 ? 1 : 2}`;
}
