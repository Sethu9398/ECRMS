
import { createContext, useContext, useState } from "react";

const RoleContext = createContext(null);

export function RoleProvider({ children }) {
    const [activeRole, setActiveRole] = useState(null);

    return (
        <RoleContext.Provider value={{ activeRole, setActiveRole }}>
            {children}
        </RoleContext.Provider>
    );
}

export function useRole() {
    return useContext(RoleContext);
}
