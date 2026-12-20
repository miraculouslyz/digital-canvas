// Standalone teaching fixture; no external library or project dependency.
module example_source(input wire [1:0] a, input wire enable,
                      output wire link_o);
  assign link_o = a[0] ^ enable;
endmodule
module example_sink(input wire clk, input wire link_i, output reg q);
  always @(posedge clk) q <= link_i;
endmodule
module example_top(input wire clk, input wire [1:0] data_i, input wire enable,
                   output wire sample_link, output wire q);
  example_source u_source(.a(data_i), .enable(enable), .link_o(sample_link));
  example_sink u_sink(.clk(clk), .link_i(sample_link), .q(q));
endmodule
