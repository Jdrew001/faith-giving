import { formatGivingDate } from '@faith-giving/faith-giving.model';

export class Utils {
    public static objectsToArray(obj: any[]) {
        return Object.entries(obj).map(([key, value]) => value);
    }

    public static formatDate = formatGivingDate;
}
