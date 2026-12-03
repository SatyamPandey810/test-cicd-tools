import React, { useState, useEffect, useRef } from 'react';

interface SearchInputProps {
  onSearch: (query: string) => Promise<any>;
  onResultsFound: (data: any) => void;
  onClear?: () => void;
  onLoading?: (isLoading: boolean) => void;
  onError?: (error: any) => void;
  placeholder?: string;
  debounceMs?: number;
  minCharacters?: number;
}

export const SearchApplicent: React.FC<SearchInputProps> = ({
  onSearch,
  onResultsFound,
  onClear,
  onLoading,
  onError,
  placeholder = "Search...",
  debounceMs = 500,
  minCharacters = 3,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // Clear any existing timeout when searchTerm changes
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Only trigger API if the search term meets the minimum length requirement
    if (searchTerm.trim().length >= minCharacters) {
      if (onLoading) onLoading(true);

      timeoutRef.current = setTimeout(async () => {
        try {
          const response = await onSearch(searchTerm.trim());
          onResultsFound(response); // Pass the whole response object
        } catch (error) {
          if (onError) onError(error);
        } finally {
          if (onLoading) onLoading(false);
        }
      }, debounceMs);
    } else {
      // Optional: Clear results if user deletes text below the threshold
      if (searchTerm.length === 0) {
        onResultsFound(null); // Keep this to clear data
        if (onClear) onClear(); // Also call the specific clear handler
      }
    }

    // Cleanup timeout on component unmount
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [searchTerm, onSearch, onResultsFound, onClear, debounceMs, minCharacters, onLoading, onError]);

  return (
    <div className="relative w-full">
      <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
        <svg className="w-4 h-4 text-slate-400" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 20 20">
          <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z"/>
        </svg>
      </div>
      <input
        type="text"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        className="block w-full p-3 pl-10 pr-10 text-sm text-white border border-slate-700 rounded-lg bg-slate-950 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all placeholder-slate-500"
        placeholder={placeholder}
        required
      />
      {searchTerm && (
        <button
          type="button"
          onClick={() => setSearchTerm("")}
          className="absolute inset-y-0 right-0 flex items-center pr-3 group"
          aria-label="Clear search"
        >
          <svg className="w-6 h-6 text-red-500   group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path>
          </svg>
        </button>
      )}
    </div>
  );
};