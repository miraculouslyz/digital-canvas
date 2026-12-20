module mux_gate(input wire a,b,sel,output wire y);
    MUX2_X1 u_mux (.A(a), .B(b), .S(sel), .Y(y));
endmodule

module select_pair(input wire a,b,sel,output wire y);
    mux_gate u_mux_gate (.a(a), .b(b), .sel(sel), .y(y));
endmodule

module state_sample(input wire d,clk,output wire q);
    DFF_X1 u_ff (.D(d), .CK(clk), .Q(q));
endmodule

module logic_select_demo(input wire data_a,data_b,select_i,sample_clk,output wire result);
    wire next_state;
    select_pair u_source (.a(data_a), .b(data_b), .sel(select_i), .y(next_state));
    state_sample u_sample (.d(next_state), .clk(sample_clk), .q(result));
endmodule
