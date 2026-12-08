/** The School often gives a class one string as both code and name; it is written once. */
export const classLabel = (classId: string, className?: string | null) =>
  className && className !== classId ? `${classId} - ${className}` : classId;
