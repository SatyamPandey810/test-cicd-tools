import React, { createContext, useContext, useMemo } from "react";

export const RTO_OPTIONS = [
   { val: "ALL", label: "All RTOs" },
  { val: "GJ01", label: "GJ01 – Ahmedabad" },
  { val: "GJ02", label: "GJ02 – Mehsana" },
  { val: "GJ03", label: "GJ03 – Rajkot" },
  { val: "GJ04", label: "GJ04 – Bhavnagar" },
  { val: "GJ05", label: "GJ05 – Surat" },
  { val: "GJ06", label: "GJ06 – Vadodara" },
  { val: "GJ07", label: "GJ07 – Nadiad" },
  { val: "GJ08", label: "GJ08 – Palanpur" },
  { val: "GJ09", label: "GJ09 – Himmatnagar" },
  { val: "GJ10", label: "GJ10 – Jamnagar" },
  { val: "GJ11", label: "GJ11 – Junagadh" },
  { val: "GJ12", label: "GJ12 – Bhuj" },
  { val: "GJ13", label: "GJ13 – Surendranagar" },
  { val: "GJ14", label: "GJ14 – Amreli" },
  { val: "GJ15", label: "GJ15 – Valsad" },
  { val: "GJ16", label: "GJ16 – Bharuch" },
  { val: "GJ17", label: "GJ17 – Godhra" },
  { val: "GJ18", label: "GJ18 – Gandhinagar" },
  { val: "GJ19", label: "GJ19 – Bardoli" },
  { val: "GJ20", label: "GJ20 – Dahod" },
  { val: "GJ21", label: "GJ21 – Navsari" },
  { val: "GJ22", label: "GJ22 – Rajpipla" },
  { val: "GJ23", label: "GJ23 – Anand" },
  { val: "GJ24", label: "GJ24 – Patan" },
  { val: "GJ25", label: "GJ25 – Porbandar" },
  { val: "GJ26", label: "GJ26 – Vyara" },
  { val: "GJ27", label: "GJ27 – Ahmedabad East" },
  { val: "GJ30", label: "GJ30 – Ahva-Dang" },
  { val: "GJ31", label: "GJ31 – Aravali" },
  { val: "GJ32", label: "GJ32 – Gir-Somnath" },
  { val: "GJ33", label: "GJ33 – Botad" },
  { val: "GJ34", label: "GJ34 – Chhota Udepur" },
  { val: "GJ35", label: "GJ35 – Lunawada" },
  { val: "GJ36", label: "GJ36 – Morbi" },
  { val: "GJ37", label: "GJ37 – Khambhaliya" },
  { val: "GJ38", label: "GJ38 – Bavla" },
  { val: "GJ39", label: "GJ39 – Anjar" },
];

interface RtoContextType {
  rtoOptions: typeof RTO_OPTIONS;
  enabledRto: string | null;
}

const RtoContext = createContext<RtoContextType>({
  rtoOptions: RTO_OPTIONS,
  enabledRto: null,
});

export const RtoProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const rtoOptions = useMemo(() => {
    const role = import.meta.env.VITE_ROLE;

    if (role === "DEVELOPER" || import.meta.env.VITE_RTO_CODE === "ALL") {
      return RTO_OPTIONS;
    }

    const rtoCode = import.meta.env.VITE_RTO_CODE;
    if (role === "TSE" && rtoCode && rtoCode !== "ALL") {
      // For a TSE with a specific RTO, only return that RTO in the options.
      const specificRto = RTO_OPTIONS.find((opt) => opt.val === rtoCode);
      return specificRto ? [specificRto] : [];
    }

    // For other roles or a TSE without a specific RTO, show all RTOs except "All RTOs".
    return RTO_OPTIONS.filter((opt) => opt.val !== "ALL");
  }, []);

  const enabledRto = useMemo(() => {
    const role = import.meta.env.VITE_ROLE;
    const rtoCode = import.meta.env.VITE_RTO_CODE;

    if (role === "DEVELOPER") {
      return null; // All are enabled
    }

    // If VITE_RTO_CODE is 'ALL', all RTOs are enabled.
    if (rtoCode === "ALL") {
      return null;
    }

    // If a specific RTO code is provided, enable only that one.
    // This applies to TSE or any other role that is not DEVELOPER.
    return rtoCode || null;
  }, []);

  return <RtoContext.Provider value={{ rtoOptions, enabledRto }}>{children}</RtoContext.Provider>;
};

export const useRto = () => useContext(RtoContext);